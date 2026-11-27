"use client";

import { useActionState, useState } from "react";
import type { SkillFolderEntry, SkillFolderSetting } from "@powerloom/core";
import { Dropdown, KeptForm, ResultLine, SettingsHead } from "@powerloom/ui";
import type { ActionResult } from "@powerloom/ui";
import { saveSkillFolders } from "./skillFolderActions";

const TITLE = "Skill folders";
const DESCRIPTION = "The folders of your skills root that every agent searches, in this order: of two skills with one name the first folder's wins. Uploads and your new skills go to the marked folder. One setting for the whole PowerLoom.";

interface SkillFoldersFormProps {
  /** The skills root as the PC sees it (SKILLS_PATH); null when this install mounts none. */
  hostRoot: string | null;
  setting: SkillFolderSetting;
  /** The folders of the root that can be listed: "." and every folder holding skills. */
  choices: string[];
}

// Settings → Agents → Skill folders (user decision 2026-11-27); a saved list counts without a restart.
export function SkillFoldersForm({ hostRoot, setting, choices }: SkillFoldersFormProps) {
  if (hostRoot === null) {
    return <NoSkillsRoot />;
  }

  return <FolderListForm hostRoot={hostRoot} setting={setting} choices={choices} />;
}

function NoSkillsRoot() {
  return (
    <section className="panel settings-card">
      <SettingsHead title={TITLE} description={DESCRIPTION} />
      <div className="settings-body">
        <p className="hint">This install mounts no skills folder: set <code>SKILLS_PATH</code> in <code>.env</code> and recreate the containers.</p>
      </div>
    </section>
  );
}

function FolderListForm({ hostRoot, setting, choices }: SkillFoldersFormProps & { hostRoot: string }) {
  const [result, action, isSaving] = useActionState<ActionResult | null, FormData>(saveSkillFolders, null);
  const [folders, setFolders] = useState(setting.folders);
  const [uploadFolder, setUploadFolder] = useState(setting.uploadFolder);
  const unlisted = choices.filter((choice) => !folders.some((folder) => folder.path === choice));

  return (
    <KeptForm action={action} className="panel settings-card">
      <SettingsHead title={TITLE} description={DESCRIPTION} />
      <div className="settings-body">
        <div className="field"><span>Skills root<small>SKILLS_PATH in .env; changing it needs the containers recreated</small></span><p className="field-value"><code>{hostRoot}</code></p></div>
        <div>
          {folders.map((folder, index) => (
            <SkillFolderRow
              key={folder.path}
              folder={folder}
              hostRoot={hostRoot}
              isUploadFolder={folder.path === uploadFolder}
              isFirst={index === 0}
              isLast={index === folders.length - 1}
              onToggle={(enabled) => setFolders(switched(folders, folder.path, enabled))}
              onChooseForUploads={() => setUploadFolder(folder.path)}
              onMove={(offset) => setFolders(moved(folders, index, offset))}
              onRemove={() => setFolders(folders.filter((other) => other.path !== folder.path))}
            />
          ))}
        </div>
        <AddSkillFolder choices={unlisted} onAdd={(path) => setFolders([...folders, { path, enabled: true }])} />
      </div>
      <div className="settings-foot">
        <ResultLine result={result} />
        <button type="submit" disabled={isSaving}>{isSaving ? "Saving…" : "Save"}</button>
      </div>
    </KeptForm>
  );
}

interface SkillFolderRowProps {
  folder: SkillFolderEntry;
  hostRoot: string;
  isUploadFolder: boolean;
  isFirst: boolean;
  isLast: boolean;
  onToggle: (enabled: boolean) => void;
  onChooseForUploads: () => void;
  onMove: (offset: -1 | 1) => void;
  onRemove: () => void;
}

// One listed folder; the form posts the rows in their order.
function SkillFolderRow({ folder, hostRoot, isUploadFolder, isFirst, isLast, onToggle, onChooseForUploads, onMove, onRemove }: SkillFolderRowProps) {
  const name = folderName(folder.path);

  return (
    <div className={`resource-row${folder.enabled ? "" : " off"}`}>
      <input type="hidden" name="folder" value={folder.path} />
      <label className="row-switch" title={folder.enabled ? "On" : "Off"}>
        <input type="checkbox" name="enabledFolder" value={folder.path} checked={folder.enabled} onChange={(event) => onToggle(event.target.checked)} aria-label={`${name} searched`} />
        <span className="switch-knob" aria-hidden="true" />
      </label>
      <span className="resource-name-text">{name}</span>
      <label className="inline">
        <input type="radio" name="uploadFolder" value={folder.path} checked={isUploadFolder} onChange={onChooseForUploads} />
        uploads go here
      </label>
      <span className="resource-target">{folder.path === "." ? hostRoot : `${hostRoot}/${folder.path}`}</span>
      <span className="resource-actions">
        <button type="button" className="secondary small" disabled={isFirst} onClick={() => onMove(-1)} aria-label={`Move ${name} up`}>↑</button>
        <button type="button" className="secondary small" disabled={isLast} onClick={() => onMove(1)} aria-label={`Move ${name} down`}>↓</button>
        <button type="button" className="danger small" onClick={onRemove} aria-label={`Remove ${name} from the list`}>Remove</button>
      </span>
    </div>
  );
}

function AddSkillFolder({ choices, onAdd }: { choices: string[]; onAdd: (path: string) => void }) {
  if (choices.length === 0) {
    return <p className="hint">Every folder with skills is listed; another one can be added once it holds a skill.</p>;
  }

  return (
    <div className="actions">
      <Dropdown label="Add folder" pill trigger={<span>Add folder <span className="text-faint">{choices.length}</span></span>}>
        {choices.map((path) => (
          <button key={path} type="button" className="menu-item" role="menuitem" onClick={() => onAdd(path)}>
            <span className="menu-text">{folderName(path)}</span>
          </button>
        ))}
      </Dropdown>
    </div>
  );
}

function folderName(path: string): string {
  return path === "." ? "The skills root itself" : path;
}

function switched(folders: SkillFolderEntry[], path: string, enabled: boolean): SkillFolderEntry[] {
  return folders.map((folder) => (folder.path === path ? { path, enabled } : folder));
}

function moved(folders: SkillFolderEntry[], index: number, offset: number): SkillFolderEntry[] {
  const reordered = [...folders];

  reordered.splice(index + offset, 0, ...reordered.splice(index, 1));

  return reordered;
}
