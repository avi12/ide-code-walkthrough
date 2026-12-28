using System;

namespace CodeWalkthrough.Core.Theme;

/// <summary>One <c>--vscode-*</c> colour variable and the Visual Studio theme colour that stands in for it.</summary>
public sealed class ThemeVariable(string name, Guid category, string keyName, ThemeColorKeyType keyType, ThemeScope scope) {
  public string Name { get; } = name;

  public Guid Category { get; } = category;

  public string KeyName { get; } = keyName;

  public ThemeColorKeyType KeyType { get; } = keyType;

  public ThemeScope Scope { get; } = scope;
}
