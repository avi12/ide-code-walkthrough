export const TreeItemCheckboxState = {
  Unchecked: 0,
  Checked: 1
} as const;

export const ViewColumn = {
  One: 1,
  Beside: -2
} as const;

export const OverviewRulerLane = {
  Left: 1,
  Center: 2,
  Right: 4
} as const;

export const TextEditorRevealType = {
  InCenterIfOutsideViewport: 2,
  AtTop: 3
} as const;

export const StatusBarAlignment = {
  Left: 1,
  Right: 2
} as const;

export const QuickPickItemKind = {
  Separator: -1,
  Default: 0
} as const;

export const CommentMode = { Preview: 1 } as const;

export const InputBoxValidationSeverity = {
  Info: 1,
  Warning: 2,
  Error: 3
} as const;

export const ProgressLocation = {
  SourceControl: 1,
  Window: 10,
  Notification: 15
} as const;

export const CommentThreadCollapsibleState = { Expanded: 1 } as const;

export const TreeItemCollapsibleState = {
  None: 0,
  Collapsed: 1,
  Expanded: 2
} as const;

export const ConfigurationTarget = { Global: 1 } as const;

export const FileType = {
  Unknown: 0,
  File: 1,
  Directory: 2,
  SymbolicLink: 64
} as const;

/** The theme kinds the diagram opener reads to pick a light or a dark palette. */
export const ColorThemeKind = {
  Light: 1,
  Dark: 2,
  HighContrast: 3,
  HighContrastLight: 4
} as const;

/** Where vscode-svelte opens a terminal, read when its native module loads. */
export const TerminalLocation = {
  Panel: 1,
  Editor: 2
} as const;

export const UIKind = {
  Desktop: 1,
  Web: 2
} as const;
