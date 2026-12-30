using System;
using System.IO;

namespace CodeWalkthrough.Core.Storage;

/// <summary>Every per-user folder and file the extension reads or writes (the host shares the settings file).</summary>
public static class StorageLocations {
  private const string PRODUCT_FOLDER_NAME = "CodeWalkthrough";

  public static string SettingsFile => PathOf(Environment.SpecialFolder.ApplicationData, "settings.json");

  public static string SecretsFolder => PathOf(Environment.SpecialFolder.LocalApplicationData, "secrets");

  public static string WebViewDataFolder => PathOf(Environment.SpecialFolder.LocalApplicationData, "webview2");

  private static string PathOf(Environment.SpecialFolder folder, string name) =>
      Path.Combine(Environment.GetFolderPath(folder), PRODUCT_FOLDER_NAME, name);
}
