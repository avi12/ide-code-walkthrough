namespace CodeWalkthrough.Core.Protocol;

/// <summary>Every method name of the protocol, in both directions.</summary>
public static class MethodNames {
  public const string START = "start";
  public const string ROOT_CHANGED = "root/changed";
  public const string PAGE_READY = "page/ready";
  public const string PAGE_MESSAGE = "page/message";
  public const string ASK = "ask";
  public const string COMMAND = "command";
  public const string API_PROVIDERS = "apiProviders";
  public const string API_KEY_SET = "apiKey/set";
  public const string API_KEY_CLEAR = "apiKey/clear";
  public const string VOICES = "voices";
  public const string VOICE_CHOOSE = "voice/choose";
  public const string REPLY_TO_STEP = "replyToStep";
  public const string SHUTDOWN = "shutdown";

  public const string PAGE_POST = "page/post";
  public const string WINDOW_SHOW = "window/show";
  public const string EDITOR_SHOW = "editor/show";
  public const string EDITOR_CLEAR = "editor/clear";
  public const string CONTEXT = "context";
  public const string NOTIFY = "notify";
  public const string OPEN_EXTERNAL = "openExternal";
  public const string OFFER = "offer";
  public const string SECRETS_GET = "secrets/get";
  public const string SECRETS_STORE = "secrets/store";
  public const string SECRETS_DELETE = "secrets/delete";
}
