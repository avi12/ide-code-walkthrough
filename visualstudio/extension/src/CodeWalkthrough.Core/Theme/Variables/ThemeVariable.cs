using System;

namespace CodeWalkthrough.Core.Theme;

/// <summary>One <c>--vscode-*</c> colour variable and the Visual Studio theme colour that stands in for it.</summary>
public sealed class ThemeVariable {
  public ThemeVariable(string name, Guid category, string keyName, ThemeColorKeyType keyType, ThemeScope scope) {
    Name = name;
    Category = category;
    KeyName = keyName;
    KeyType = keyType;
    Scope = scope;
  }

  public string Name {
    get;
  }

  public Guid Category {
    get;
  }

  public string KeyName {
    get;
  }

  public ThemeColorKeyType KeyType {
    get;
  }

  public ThemeScope Scope {
    get;
  }
}
