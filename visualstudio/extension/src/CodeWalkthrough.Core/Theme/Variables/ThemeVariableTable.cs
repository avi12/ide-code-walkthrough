using System;
using System.Collections.Generic;

namespace CodeWalkthrough.Core.Theme;

/// <summary>
/// The one mapping from the variables the pages read (vscode/webview/harness/themes.ts) to Visual Studio theme
/// colours. Key names and types are those the VS SDK's <c>EnvironmentColors</c>, <c>CommonControlsColors</c> and
/// <c>TreeViewColors</c> <c>*ColorKey</c> properties carry (each row's comment names the property it stands for).
/// </summary>
public static class ThemeVariableTable {
  // The Visual Studio colour categories (EnvironmentColors.Category and friends)
  private static readonly Guid Environment = new("624ed9c3-bdfd-41fa-96c3-7c824ea32e3d");
  private static readonly Guid CommonControls = new("c01072a1-a915-4abf-89b7-e2f9e8ec4c7f");
  private static readonly Guid TreeView = new("92ecf08e-8b13-4cf4-99e9-ae2692382185");

  public static IReadOnlyList<ThemeVariable> Colors {
    get;
  } = [
    // EnvironmentColors.ToolWindowTextColorKey
    new("--vscode-foreground", Environment, "ToolWindowText"),
    // EnvironmentColors.SystemGrayTextColorKey
    new("--vscode-descriptionForeground", Environment, "GrayText"),
    // EnvironmentColors.ToolWindowBackgroundColorKey
    new("--vscode-editor-background", Environment, "ToolWindowBackground"),
    new("--vscode-sideBar-background", Environment, "ToolWindowBackground"),
    // EnvironmentColors.ToolWindowBorderColorKey
    new("--vscode-panel-border", Environment, "ToolWindowBorder"),
    // CommonControlsColors.TextBoxBorderColorKey
    new("--vscode-widget-border", CommonControls, "TextBoxBorder"),
    // CommonControlsColors.ButtonDefaultColorKey, ButtonDefaultTextColorKey, ButtonHoverColorKey, ButtonBorderColorKey
    new("--vscode-button-background", CommonControls, "ButtonDefault"),
    new("--vscode-button-foreground", CommonControls, "ButtonDefault", IsForeground: true),
    new("--vscode-button-hoverBackground", CommonControls, "ButtonHover"),
    new("--vscode-button-border", CommonControls, "ButtonBorder", IsHighContrastOnly: true),
    // CommonControlsColors.FocusVisualColorKey
    new("--vscode-focusBorder", CommonControls, "FocusVisual"),
    // EnvironmentColors.ControlLinkTextColorKey
    new("--vscode-textLink-foreground", Environment, "ControlLinkText"),
    // CommonControlsColors.TextBoxBackgroundColorKey, TextBoxTextColorKey, TextBoxBorderColorKey, TextBoxWatermarkColorKey
    new("--vscode-input-background", CommonControls, "TextBoxBackground"),
    new("--vscode-input-foreground", CommonControls, "TextBoxText"),
    new("--vscode-input-border", CommonControls, "TextBoxBorder"),
    new("--vscode-input-placeholderForeground", CommonControls, "TextBoxWatermark"),
    // CommonControlsColors.ComboBoxListItemBackgroundHoverColorKey
    new("--vscode-list-hoverBackground", CommonControls, "ComboBoxListItemBackgroundHover"),
    // TreeViewColors.SelectedItemActiveColorKey, SelectedItemActiveTextColorKey
    new("--vscode-list-activeSelectionBackground", TreeView, "SelectedItemActive"),
    new("--vscode-list-activeSelectionForeground", TreeView, "SelectedItemActive", IsForeground: true),
    // EnvironmentColors.EnvironmentBackgroundColorKey
    new("--vscode-textCodeBlock-background", Environment, "EnvironmentBackground"),
    // EnvironmentColors.ToolWindowValidationErrorTextColorKey
    new("--vscode-errorForeground", Environment, "ToolWindowValidationErrorText"),
    // EnvironmentColors.CommandBarMenuBackgroundGradientBeginColorKey, CommandBarTextActiveColorKey, CommandBarMenuBorderColorKey
    new("--vscode-menu-background", Environment, "CommandBarMenuBackgroundGradientBegin"),
    new("--vscode-menu-foreground", Environment, "CommandBarTextActive"),
    new("--vscode-menu-border", Environment, "CommandBarMenuBorder"),
    new("--vscode-editorWidget-background", Environment, "CommandBarMenuBackgroundGradientBegin"),
    // EnvironmentColors.DropShadowBackgroundColorKey
    new("--vscode-widget-shadow", Environment, "DropShadowBackground"),
    // TreeViewColors.HighlightedSpanColorKey
    new("--vscode-editor-findMatchHighlightBackground", TreeView, "HighlightedSpan"),
    // EnvironmentColors.VizSurface*MediumColorKey
    new("--vscode-charts-blue", Environment, "VizSurfaceSoftBlueMedium"),
    new("--vscode-charts-purple", Environment, "VizSurfacePlumMedium"),
    new("--vscode-charts-green", Environment, "VizSurfaceGreenMedium"),
    new("--vscode-charts-orange", Environment, "VizSurfaceBrownMedium"),
    new("--vscode-charts-yellow", Environment, "VizSurfaceGoldMedium"),
    new("--vscode-charts-red", Environment, "VizSurfaceRedMedium"),
    // EnvironmentColors.SystemWindowFrameColorKey, SystemHighlightColorKey
    new("--vscode-contrastBorder", Environment, "WindowFrame", IsHighContrastOnly: true),
    new("--vscode-contrastActiveBorder", Environment, "Highlight", IsHighContrastOnly: true)
  ];
}
