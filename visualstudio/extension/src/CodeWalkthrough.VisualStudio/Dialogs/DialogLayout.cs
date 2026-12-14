using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Input;
using CodeWalkthrough.VisualStudio.Localization;
using Microsoft.VisualStudio.PlatformUI;

namespace CodeWalkthrough.VisualStudio.Dialogs;

/// <summary>
/// The shared shell of the extension's dialogs: themed, in the language and direction of Visual Studio, a prompt on top
/// and OK / Cancel at the bottom. The dialog is named by its title, and <c>labelled</c> (the control the user types in
/// or picks from) by the prompt, so a screen reader says what is asked as the focus lands there; Tab cycles inside it.
/// </summary>
internal static class DialogLayout
{
    private const double Width = 460;
    private const double Spacing = 8;
    private const double ButtonWidth = 80;

    public static DialogWindow Create(string title, string prompt, UIElement body, UIElement labelled)
    {
        var dialog = new DialogWindow
        {
            Title = title,
            Width = Width,
            SizeToContent = SizeToContent.Height,
            ResizeMode = ResizeMode.NoResize,
            WindowStartupLocation = WindowStartupLocation.CenterOwner,
            HasMinimizeButton = false,
            HasMaximizeButton = false,
            FlowDirection = UiText.FlowDirection
        };
        AutomationProperties.SetName(dialog, title);
        AutomationProperties.SetHelpText(dialog, prompt);
        dialog.SetResourceReference(Control.BackgroundProperty, EnvironmentColors.ToolWindowBackgroundBrushKey);
        dialog.SetResourceReference(Control.ForegroundProperty, EnvironmentColors.ToolWindowTextBrushKey);

        var ok = new Button { Content = Text.Ok, IsDefault = true, Width = ButtonWidth, Margin = new Thickness(0, 0, Spacing, 0) };
        ok.Click += (_, _) => dialog.DialogResult = true;
        var cancel = new Button { Content = Text.Cancel, IsCancel = true, Width = ButtonWidth };
        var buttons = new StackPanel
        {
            Orientation = Orientation.Horizontal,
            HorizontalAlignment = HorizontalAlignment.Right,
            Margin = new Thickness(0, Spacing, 0, 0)
        };
        buttons.Children.Add(ok);
        buttons.Children.Add(cancel);

        var label = new TextBlock { Text = prompt, TextWrapping = TextWrapping.Wrap, Margin = new Thickness(0, 0, 0, Spacing) };
        label.SetResourceReference(TextBlock.ForegroundProperty, EnvironmentColors.ToolWindowTextBrushKey);
        AutomationProperties.SetLabeledBy(labelled, label);
        AutomationProperties.SetName(ok, Text.Ok);
        AutomationProperties.SetName(cancel, Text.Cancel);
        var content = new StackPanel { Margin = new Thickness(Spacing * 2) };
        KeyboardNavigation.SetTabNavigation(content, KeyboardNavigationMode.Cycle);
        content.Children.Add(label);
        content.Children.Add(body);
        content.Children.Add(buttons);
        dialog.Content = content;
        return dialog;
    }
}
