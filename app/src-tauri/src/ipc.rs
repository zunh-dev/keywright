//! The typed IPC between the app and its UI (tech spec §12.1, ADR-0010).
//!
//! Commands and events are declared here once, in Rust. [`builder`] hands them to Tauri,
//! and writes them out as TypeScript, into `app/ui/src/ipc/bindings.ts`: a command
//! becomes a typed function, an event a typed listener, and a payload a type. The test
//! below fails when that file is out of date; `mise run generate:bindings` rewrites it.
//!
//! - **Commands** are thin: each sends the session a command, or asks the core, and holds
//!   no logic of its own. Those that change keys are in [`edit`].
//! - **Events** carry snapshots of what the UI shows, such as `session://state`,
//!   `session://keymap` for the canvas, and `session://battery`.
//! - **Keys** are named as the input source the person types in names them
//!   ([`input_source`]), in every payload that names keys.
//! - **Errors** are codes with data, never English text ([`error::AppError`]): the UI words them.
//!
//! A window may call a command only if its capability allows it: build.rs lists the
//! commands, and `capabilities/` grants them.
//!
//! The UI's tests and design gallery draw the simulated Sofle's keymap, as `session_keymap`
//! gives it, and use the key catalog, from `app/ui/src/test/sofle.ts`. A test below keeps
//! that file up to date too, and `tsc` checks it against the bindings.

mod action;
mod backup_settings;
mod backups;
mod battery;
mod bluetooth;
mod connection;
mod diagnostics;
mod edit;
mod error;
mod firmware;
mod first_run;
mod general;
mod globe;
mod guard;
mod input_source;
mod keymap;
mod layers;
mod mac_check;
mod menu;
mod quit;
mod review;
mod session;
mod stock;
mod window;

use std::path::PathBuf;
use std::sync::{Arc, Mutex};

use keywright_core::keymap::Binding;
use keywright_core::keys::source::Labels;
use keywright_device::{Backups, Session};
use tauri_specta::{Builder, ErrorHandlingMode, collect_commands, collect_events};
use tokio::sync::watch;

use tauri::{AppHandle, Runtime};
use tokio::sync::oneshot;

use crate::mac_check::Dismissals;

pub use self::backups::{
    ImportRequested, OpenedEarly, open_early_files, open_files, open_window as open_backups_window,
};
pub use self::battery::{BatteryChanged, BatteryState, BatteryStatus, follow as follow_battery};
pub use self::firmware::{FirmwareProgress, open_window as open_firmware_window};
pub use self::general::SettingsState;
pub use self::globe::follow as follow_globe;
pub use self::input_source::{InputSourceChanged, follow as follow_input_source};
pub use self::keymap::KeymapChanged;
pub use self::menu::MenuItemChosen;
pub use self::quit::{QuitGuard, QuitRequested};
pub use self::session::{
    SessionState, SessionStateChanged, SessionStatus, Transport, Update, follow,
};
pub use self::window::{TrafficLights, TrafficLightsMoved, follow as follow_traffic_lights};

/// What the payloads say besides what the session holds: what keys are called, which of the
/// Mac check's findings the person dismissed, and whether keys show their ZMK names.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Context {
    /// What keys are called in the input source the person types in (MAC-5), which
    /// [`input_source`] keeps up to date.
    pub labels: Labels,
    /// What keys are called in the input source chosen for secondary labels (MAC-6), if
    /// one is and it can be read, which [`input_source`] keeps up to date.
    pub secondary: Option<Labels>,
    /// The Mac check's findings dismissed, by keyboard (MAC-7), which [`mac_check`]
    /// changes.
    pub dismissed: Dismissals,
    /// Whether keys show their raw bindings too (_Show ZMK names_, EDIT-6), which
    /// [`general`] changes.
    pub zmk_names: bool,
}

/// What the commands share.
pub struct AppState {
    /// The device session.
    pub session: Session,
    /// What the key last copied does, to paste (⌘C, ⌘V).
    clipboard: Mutex<Option<Binding>>,
    /// What the payloads say besides what the session holds.
    context: watch::Sender<Arc<Context>>,
    /// Where the Mac check's dismissals are saved, or nowhere, as in tests.
    dismissals: Option<PathBuf>,
    /// The automatic backups' folder, which the session backs up into, or none, as for a
    /// simulated keyboard.
    backups: Option<Backups>,
    /// The backup waiting in the Import preview.
    import: backups::PendingImport,
    /// The Firmware Update assistant's files and update.
    firmware: firmware::FirmwareState,
}

impl AppState {
    /// The commands' state, around a session, with nothing copied, keys called as on a US
    /// keyboard until the input source is read, and nothing dismissed.
    pub fn new(session: Session) -> Self {
        Self {
            session,
            clipboard: Mutex::new(None),
            context: watch::Sender::new(Arc::default()),
            dismissals: None,
            backups: None,
            import: backups::PendingImport::default(),
            firmware: firmware::FirmwareState::default(),
        }
    }

    /// The same, with the automatic backups' folder the session backs up into, for the
    /// Backups window.
    pub fn with_backups(mut self, backups: Option<Backups>) -> Self {
        self.backups = backups;
        self
    }

    /// The same, with the Mac check's dismissals saved in `file`, and those it holds.
    pub fn with_dismissals(mut self, file: Option<PathBuf>) -> Self {
        let dismissed = file.as_deref().map_or_default(Dismissals::read);
        self.context
            .send_modify(|context| Arc::make_mut(context).dismissed = dismissed);
        self.dismissals = file;
        self
    }

    /// The same, with keys showing their raw bindings too, or not (EDIT-6).
    #[must_use]
    pub fn with_zmk_names(self, on: bool) -> Self {
        self.set_zmk_names(on);
        self
    }

    /// Shows keys' raw bindings too, or stops: the canvas gets its keymap again.
    fn set_zmk_names(&self, on: bool) {
        self.context.send_if_modified(|context| {
            let changed = context.zmk_names != on;
            Arc::make_mut(context).zmk_names = on;
            changed
        });
    }

    /// What the payloads say now besides what the session holds.
    fn context(&self) -> Arc<Context> {
        Arc::clone(&self.context.borrow())
    }

    /// The same, now and each time it changes, for [`follow`].
    pub fn follow_context(&self) -> watch::Receiver<Arc<Context>> {
        self.context.subscribe()
    }
}

/// Runs `run` on the main thread, where AppKit and macOS's input sources are used, and
/// gives what it returns, or `None` if the app is quitting.
async fn on_main_thread<R: Runtime, T: Send + 'static>(
    app: &AppHandle<R>,
    run: impl FnOnce() -> T + Send + 'static,
) -> Option<T> {
    let (sender, answer) = oneshot::channel();
    app.run_on_main_thread(move || {
        let _ = sender.send(run());
    })
    .ok()?;
    answer.await.ok()
}

/// The commands and events the UI can use.
pub fn builder() -> Builder<tauri::Wry> {
    Builder::new()
        .error_handling(ErrorHandlingMode::Result)
        .disable_serde_phases()
        .commands(collect_commands![
            session::session_state,
            battery::battery_levels,
            bluetooth::bluetooth_permission,
            bluetooth::allow_bluetooth,
            bluetooth::open_bluetooth_settings,
            general::general_settings,
            general::set_menu_bar,
            general::set_open_at_login,
            general::open_login_items_settings,
            general::set_low_battery,
            general::set_appearance,
            general::set_zmk_names,
            backup_settings::backup_settings,
            backup_settings::set_backups_kept,
            backup_settings::show_backups_folder,
            first_run::first_run_pending,
            first_run::finish_first_run,
            first_run::reset_first_run,
            diagnostics::diagnostics,
            diagnostics::copy_diagnostics,
            diagnostics::open_new_issue,
            keymap::session_keymap,
            action::key_catalog,
            action::keyboard_type,
            action::dom_codes,
            action::shortcut_words,
            action::mac_actions,
            edit::set_action,
            edit::swap_keys,
            edit::copy_key,
            edit::copy_action,
            edit::paste_action,
            edit::set_keys,
            edit::undo,
            edit::redo,
            menu::menu_set,
            menu::edit_text,
            layers::layer_name_problem,
            layers::rename_layer,
            layers::move_layer,
            layers::remove_layer,
            layers::add_layer,
            connection::keyboard_guide,
            connection::start_demo,
            connection::leave_demo,
            connection::session_retry,
            connection::keep_unsaved_changes,
            connection::discard_unsaved_changes,
            connection::reapply_changes,
            connection::discard_changes,
            review::review_changes,
            review::revert_change,
            review::save_changes,
            quit::quit_now,
            stock::restore_stock_keys,
            stock::restore_stock_layer,
            stock::restore_stock_settings,
            mac_check::fix_mac_keys,
            mac_check::dismiss_mac_findings,
            input_source::secondary_labels,
            input_source::set_secondary_labels,
            globe::use_as_globe,
            globe::globe_key,
            globe::turn_off_globe,
            window::traffic_lights,
            backups::backups,
            backups::backup_preview,
            backups::restore_backup,
            backups::show_backup_in_finder,
            backups::import_preview,
            backups::apply_import,
            backups::cancel_import,
            backups::import_pending,
            backups::import_file,
            backups::export_keymap,
            firmware::firmware_guide,
            firmware::firmware_back_up,
            firmware::choose_firmware,
            firmware::update_half,
            firmware::cancel_update
        ])
        .events(collect_events![
            SessionStateChanged,
            BatteryChanged,
            KeymapChanged,
            MenuItemChosen,
            QuitRequested,
            TrafficLightsMoved,
            InputSourceChanged,
            ImportRequested,
            FirmwareProgress
        ])
}

#[cfg(test)]
mod tests {
    use std::fs;
    use std::path::{Path, PathBuf};

    use keywright_core::keys::source::Labels;
    use keywright_device::{Connection, Peer, Session, State};
    use keywright_sim::Simulator;
    use specta_typescript::Typescript;

    use super::keymap::Keymap;
    use super::{Context, builder};

    /// Set to rewrite the bindings and the UI's test keymap instead of checking them, as
    /// `mise run generate:bindings` does.
    const UPDATE: &str = "KEYWRIGHT_UPDATE_BINDINGS";

    /// A file in the UI's sources.
    fn ui_file(path: &str) -> PathBuf {
        Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../ui/src")
            .join(path)
    }

    /// The TypeScript the bindings are written in.
    fn typescript() -> Typescript {
        Typescript::default().header(
            "// The UI's typed IPC, generated from keywright-app (src/ipc.rs). Don't edit it: run\n\
             // `mise run generate:bindings` after changing a command, event or payload.\n",
        )
    }

    #[test]
    fn the_ui_bindings_are_up_to_date() {
        let committed = ui_file("ipc/bindings.ts");
        if std::env::var_os(UPDATE).is_some() {
            builder().export(typescript(), &committed).unwrap();
            return;
        }
        let fresh =
            std::env::temp_dir().join(format!("keywright-bindings-{}.ts", std::process::id()));
        builder().export(typescript(), &fresh).unwrap();
        let generated = fs::read_to_string(&fresh).unwrap();
        fs::remove_file(&fresh).unwrap();
        let current = fs::read_to_string(&committed).unwrap_or_default();
        assert!(
            generated == current,
            "app/ui/src/ipc/bindings.ts is out of date: run `mise run generate:bindings`"
        );
    }

    #[tokio::test]
    async fn the_ui_test_keymap_is_up_to_date() {
        let session = Session::start();
        let keyboard = Simulator::sofle().unwrap();
        keyboard.press_unlock_key();
        session
            .connect(Connection::new(keyboard.connect(), Peer::Simulated))
            .await
            .unwrap();
        session
            .wait_for(|state| *state == State::Ready)
            .await
            .unwrap();
        let keymap = Keymap::of(&session.snapshot().await.unwrap(), &Context::default()).unwrap();
        let generated = format!(
            "// The simulated Sofle's stock keymap, as `session_keymap` gives it, the key\n\
             // tables, as `key_catalog` and `dom_codes` do, the Mac actions on macOS 27, as\n\
             // `mac_actions` does there, and its guide, as `keyboard_guide` does, generated\n\
             // from keywright-app (src/ipc.rs) for the UI's tests and gallery. Don't edit it:\n\
             // run `mise run generate:bindings`.\n\
             import type {{ Choice, DomCode, KeyboardGuide, KeyEntry, Keymap }} from \"../ipc/bindings.ts\";\n\
             \n\
             export const sofleKeymap: Keymap = {};\n\
             \n\
             export const keyCatalog: KeyEntry[] = {};\n\
             \n\
             export const domCodes: DomCode[] = {};\n\
             \n\
             export const macActions: Choice[] = {};\n\
             \n\
             export const sofleGuide: KeyboardGuide = {};\n",
            serde_json::to_string_pretty(&keymap).unwrap(),
            serde_json::to_string_pretty(&super::action::catalog(&Labels::us())).unwrap(),
            serde_json::to_string_pretty(&super::action::dom_codes()).unwrap(),
            serde_json::to_string_pretty(&super::action::mac_choices(
                Some(keywright_core::mac::presets::MacOsVersion(27)),
                &Labels::us()
            ))
            .unwrap(),
            serde_json::to_string_pretty(&super::connection::keyboard_guide(Some(
                "keebart-sofle-choc-pro-bt".to_owned()
            )))
            .unwrap()
        );

        let committed = ui_file("test/sofle.ts");
        if std::env::var_os(UPDATE).is_some() {
            fs::write(&committed, generated).unwrap();
            return;
        }
        let current = fs::read_to_string(&committed).unwrap_or_default();
        assert!(
            generated == current,
            "app/ui/src/test/sofle.ts is out of date: run `mise run generate:bindings`"
        );
    }
}
