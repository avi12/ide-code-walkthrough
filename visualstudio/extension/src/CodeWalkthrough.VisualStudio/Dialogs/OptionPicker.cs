using System.Linq;
using System.Windows.Automation;
using System.Windows.Controls;
using CodeWalkthrough.Core.Protocol;
using CodeWalkthrough.VisualStudio.Localization;
using Microsoft.VisualStudio.Shell;

namespace CodeWalkthrough.VisualStudio.Dialogs;

/// <summary>Picks one <see cref="PickerOption"/> from a list, optionally narrowed by a filter box.</summary>
internal static class OptionPicker
{
    private const double ListHeight = 320;
    private const double FilterHeight = 24;
    private const double FilterGap = 6;

    public static PickerOption? Pick(string title, PickerStep step)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        var options = step.Options;
        var list = new ListBox { Height = ListHeight, DisplayMemberPath = nameof(PickerOption.Text), ItemsSource = options };
        list.SelectedItem = options.FirstOrDefault(option => option.Value == step.Current) ?? options.FirstOrDefault();
        var body = new StackPanel();
        var filter = new TextBox { MinHeight = FilterHeight, Margin = new System.Windows.Thickness(0, 0, 0, FilterGap) };
        filter.TextChanged += (_, _) => list.ItemsSource = options.Where(option => option.Matches(filter.Text.Trim())).ToList();
        AutomationProperties.SetName(filter, Text.FilterLabel);
        if (step.IsFilterable)
        {
            body.Children.Add(filter);
        }

        body.Children.Add(list);
        var dialog = DialogLayout.Create(title, step.Prompt, body, list);
        list.MouseDoubleClick += (_, _) => dialog.DialogResult = list.SelectedItem is not null;
        dialog.Loaded += (_, _) =>
        {
            list.ScrollIntoView(list.SelectedItem);
            _ = step.IsFilterable ? filter.Focus() : list.Focus();
        };
        return dialog.ShowModal() == true ? list.SelectedItem as PickerOption : null;
    }
}
