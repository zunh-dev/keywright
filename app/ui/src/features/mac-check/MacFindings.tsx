import { TriangleAlert } from "lucide-react";
import { useId } from "react";

import { useStore } from "../../app/store.ts";
import { Button } from "../../design-system/Button.tsx";
import { Icon } from "../../design-system/Icon.tsx";
import { useMessages } from "../../i18n/messages.ts";
import type { Layer, MacFinding } from "../../ipc/bindings.ts";
import { showKeys } from "../keyboard-canvas/edits.ts";
import { LayerName } from "../keyboard-canvas/Keycap.tsx";
import { dismiss, fixKeys, keyOf } from "./actions.ts";

import styles from "./MacCheck.module.css";

/** Whether the keymap can be changed now, so a fix can be tried. */
function useEditable(): boolean {
  return useStore((store) => store.session?.state.kind === "ready");
}

/**
 * One finding (design §11.3): what the key types and where it is, which shows it, why it
 * doesn't work on a Mac, and Use ⌘C, where there's a fix, and Dismiss. Its buttons say
 * which finding they're for, so each of a list's Dismiss buttons can be told apart.
 */
function Finding({ found }: { found: MacFinding }) {
  const messages = useMessages();
  const editable = useEditable();
  const name = useId();
  return (
    <li className={styles.finding}>
      <span className={styles.icon}>
        <Icon icon={TriangleAlert} />
      </span>
      <span className={styles.text}>
        <strong id={name}>{found.name}</strong>
        <Button
          variant="quiet"
          size="compact"
          aria-label={messages.format("mac.show-key", { place: found.place })}
          onPress={() => showKeys([keyOf(found)])}
        >
          {found.place}
        </Button>
        <span>{found.reason}</span>
        <span className={styles.buttons}>
          {found.fix === null || found.fix === undefined ? null : (
            <Button
              size="compact"
              isDisabled={!editable}
              aria-describedby={name}
              onPress={() => void fixKeys([found])}
            >
              {messages.format("mac.fix", { fix: found.fix })}
            </Button>
          )}
          <Button
            variant="quiet"
            size="compact"
            aria-describedby={name}
            onPress={() => void dismiss([found])}
          >
            {messages.format("mac.dismiss")}
          </Button>
        </span>
      </span>
    </li>
  );
}

/** Findings of the Mac compatibility check, each with its fix (MAC-7). */
export function MacFindings({ findings }: { findings: readonly MacFinding[] }) {
  return (
    <ul className={styles.findings} role="list">
      {findings.map((found) => (
        <Finding
          key={`${found.finding.layer}:${found.finding.position}:${found.finding.page}:${found.finding.id}`}
          found={found}
        />
      ))}
    </ul>
  );
}

/**
 * The layers' findings, each layer under its name, as the toolbar's ⚠ and the first run's
 * Mac check list them. A long list scrolls.
 */
export function FindingsByLayer({ layers }: { layers: readonly Layer[] }) {
  return (
    <div className={styles.layers}>
      {layers.map((layer) => (
        <section key={layer.id} className={styles.layer}>
          <h3 className={styles.layerName}>
            <LayerName id={layer.id} name={layer.name} />
          </h3>
          <MacFindings findings={layer.macFindings} />
        </section>
      ))}
    </div>
  );
}

/**
 * Fix All: puts in every finding's Mac replacement as one change to try (design §8), and
 * says it's to review. Nothing while no finding has a fix.
 */
export function FixAll({ findings }: { findings: readonly MacFinding[] }) {
  const messages = useMessages();
  const editable = useEditable();
  if (!findings.some((found) => found.fix !== null)) return null;
  return (
    <div className={styles.fixAll}>
      <p className={styles.note}>{messages.format("mac.fix-note")}</p>
      <Button
        variant="primary"
        size="compact"
        isDisabled={!editable}
        onPress={() => void fixKeys(findings)}
      >
        {messages.format("mac.fix-all")}
      </Button>
    </div>
  );
}
