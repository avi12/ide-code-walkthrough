using System;
using System.Collections.Generic;

namespace CodeWalkthrough.Core.Theme;

/// <summary>
/// The one mapping from the variables the pages read (vscode/webview/harness/themes.ts) to Visual Studio theme
/// colours. Key names and types are those the VS SDK's <c>EnvironmentColors</c>, <c>CommonControlsColors</c> and
/// <c>TreeViewColors</c> <c>*ColorKey</c> properties carry (each row's comment names the property it stands for).
/// </summary>
public static class ThemeVariableTable {
  private const ThemeColorKeyType BACKGROUND = ThemeColorKeyType.Background;
  private const ThemeColorKeyType FOREGROUND = ThemeColorKeyType.Foreground;
  private const ThemeScope ALWAYS = ThemeScope.Always;
  private const ThemeScope HIGH_CONTRAST_ONLY = ThemeScope.HighContrastOnly;

  // The Visual Studio colour categories (EnvironmentColors.Category and friends)
  private static readonly Guid Environment = new("624ed9c3-bdfd-41fa-96c3-7c824ea32e3d");
  private static readonly Guid CommonControls = new("c01072a1-a915-4abf-89b7-e2f9e8ec4c7f");
  private static readonly Guid TreeView = new("92ecf08e-8b13-4cf4-99e9-ae2692382185");

  public static IReadOnlyList<ThemeVariable> Colors {
    get;
  } = new[]
  {
        // EnvironmentColors.ToolWindowTextColorKey
        new ThemeVariable("--vscode-foreground", Environment, "ToolWindowText", BACKGROUND, ALWAYS),
        // EnvironmentColors.SystemGrayTextColorKey
        new ThemeVariable("--vscode-descriptionForeground", Environment, "GrayText", BACKGROUND, ALWAYS),
        // EnvironmentColors.ToolWindowBackgroundColorKey
        new ThemeVariable("--vscode-editor-background", Environment, "ToolWindowBackground", BACKGROUND, ALWAYS),
        new ThemeVariable("--vscode-sideBar-background", Environment, "ToolWindowBackground", BACKGROUND, ALWAYS),
        // EnvironmentColors.ToolWindowBorderColorKey
        new ThemeVariable("--vscode-panel-border", Environment, "ToolWindowBorder", BACKGROUND, ALWAYS),
        // CommonControlsColors.TextBoxBorderColorKey
        new ThemeVariable("--vscode-widget-border", CommonControls, "TextBoxBorder", BACKGROUND, ALWAYS),
        // CommonControlsColors.ButtonDefaultColorKey, ButtonDefaultTextColorKey, ButtonHoverColorKey, ButtonBorderColorKey
        new ThemeVariable("--vscode-button-background", CommonControls, "ButtonDefault", BACKGROUND, ALWAYS),
        new ThemeVariable("--vscode-button-foreground", CommonControls, "ButtonDefault", FOREGROUND, ALWAYS),
        new ThemeVariable("--vscode-button-hoverBackground", CommonControls, "ButtonHover", BACKGROUND, ALWAYS),
        new ThemeVariable("--vscode-button-border", CommonControls, "ButtonBorder", BACKGROUND, HIGH_CONTRAST_ONLY),
        // CommonControlsColors.FocusVisualColorKey
        new ThemeVariable("--vscode-focusBorder", CommonControls, "FocusVisual", BACKGROUND, ALWAYS),
        // EnvironmentColors.ControlLinkTextColorKey
        new ThemeVariable("--vscode-textLink-foreground", Environment, "ControlLinkText", BACKGROUND, ALWAYS),
        // CommonControlsColors.TextBoxBackgroundColorKey, TextBoxTextColorKey, TextBoxBorderColorKey, TextBoxWatermarkColorKey
        new ThemeVariable("--vscode-input-background", CommonControls, "TextBoxBackground", BACKGROUND, ALWAYS),
        new ThemeVariable("--vscode-input-foreground", CommonControls, "TextBoxText", BACKGROUND, ALWAYS),
        new ThemeVariable("--vscode-input-border", CommonControls, "TextBoxBorder", BACKGROUND, ALWAYS),
        new ThemeVariable("--vscode-input-placeholderForeground", CommonControls, "TextBoxWatermark", BACKGROUND, ALWAYS),
        // CommonControlsColors.ComboBoxListItemBackgroundHoverColorKey
        new ThemeVariable("--vscode-list-hoverBackground", CommonControls, "ComboBoxListItemBackgroundHover", BACKGROUND, ALWAYS),
        // TreeViewColors.SelectedItemActiveColorKey, SelectedItemActiveTextColorKey
        new ThemeVariable("--vscode-list-activeSelectionBackground", TreeView, "SelectedItemActive", BACKGROUND, ALWAYS),
        new ThemeVariable("--vscode-list-activeSelectionForeground", TreeView, "SelectedItemActive", FOREGROUND, ALWAYS),
        // EnvironmentColors.EnvironmentBackgroundColorKey
        new ThemeVariable("--vscode-textCodeBlock-background", Environment, "EnvironmentBackground", BACKGROUND, ALWAYS),
        // EnvironmentColors.ToolWindowValidationErrorTextColorKey
        new ThemeVariable("--vscode-errorForeground", Environment, "ToolWindowValidationErrorText", BACKGROUND, ALWAYS),
        // EnvironmentColors.CommandBarMenuBackgroundGradientBeginColorKey, CommandBarTextActiveColorKey, CommandBarMenuBorderColorKey
        new ThemeVariable("--vscode-menu-background", Environment, "CommandBarMenuBackgroundGradientBegin", BACKGROUND, ALWAYS),
        new ThemeVariable("--vscode-menu-foreground", Environment, "CommandBarTextActive", BACKGROUND, ALWAYS),
        new ThemeVariable("--vscode-menu-border", Environment, "CommandBarMenuBorder", BACKGROUND, ALWAYS),
        new ThemeVariable("--vscode-editorWidget-background", Environment, "CommandBarMenuBackgroundGradientBegin", BACKGROUND, ALWAYS),
        // EnvironmentColors.DropShadowBackgroundColorKey
        new ThemeVariable("--vscode-widget-shadow", Environment, "DropShadowBackground", BACKGROUND, ALWAYS),
        // TreeViewColors.HighlightedSpanColorKey
        new ThemeVariable("--vscode-editor-findMatchHighlightBackground", TreeView, "HighlightedSpan", BACKGROUND, ALWAYS),
        // EnvironmentColors.VizSurface*MediumColorKey
        new ThemeVariable("--vscode-charts-blue", Environment, "VizSurfaceSoftBlueMedium", BACKGROUND, ALWAYS),
        new ThemeVariable("--vscode-charts-purple", Environment, "VizSurfacePlumMedium", BACKGROUND, ALWAYS),
        new ThemeVariable("--vscode-charts-green", Environment, "VizSurfaceGreenMedium", BACKGROUND, ALWAYS),
        new ThemeVariable("--vscode-charts-orange", Environment, "VizSurfaceBrownMedium", BACKGROUND, ALWAYS),
        new ThemeVariable("--vscode-charts-yellow", Environment, "VizSurfaceGoldMedium", BACKGROUND, ALWAYS),
        new ThemeVariable("--vscode-charts-red", Environment, "VizSurfaceRedMedium", BACKGROUND, ALWAYS),
        // EnvironmentColors.SystemWindowFrameColorKey, SystemHighlightColorKey
        new ThemeVariable("--vscode-contrastBorder", Environment, "WindowFrame", BACKGROUND, HIGH_CONTRAST_ONLY),
        new ThemeVariable("--vscode-contrastActiveBorder", Environment, "Highlight", BACKGROUND, HIGH_CONTRAST_ONLY)
    };
}
