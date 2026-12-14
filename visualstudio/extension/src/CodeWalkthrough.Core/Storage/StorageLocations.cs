using System;
using System.IO;

namespace CodeWalkthrough.Core.Storage;

/// <summary>Every per-user folder and file the extension reads or writes (the host shares the settings file).</summary>
public static class StorageLocations {
  public const string PRODUCT_FOLDER_NAME = "CodeWalkthrough";
  private const string SETTINGS_FILE_NAME = "settings.json";
  private const string SECRETS_FOLDER_NAME = "secrets";
  private const string WEB_VIEW_FOLDER_NAME = "webview2";

  public static string SettingsFile =>
      Path.Combine(Roaming(), PRODUCT_FOLDER_NAME, SETTINGS_FILE_NAME);

  public static string SecretsFolder => Path.Combine(Local(), PRODUCT_FOLDER_NAME, SECRETS_FOLDER_NAME);

  public static string WebViewDataFolder => Path.Combine(Local(), PRODUCT_FOLDER_NAME, WEB_VIEW_FOLDER_NAME);

  private static string Roaming() => Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);

  private static string Local() => Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
}
