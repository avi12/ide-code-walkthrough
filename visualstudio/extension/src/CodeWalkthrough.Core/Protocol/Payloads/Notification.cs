using Newtonsoft.Json.Linq;

namespace CodeWalkthrough.Core.Protocol;

/// <summary>The params of <c>notify</c>.</summary>
public sealed class Notification {
  private const string WARN_LEVEL = "warn";

  public Notification(NotifyLevel level, string message) {
    Level = level;
    Message = message;
  }

  public NotifyLevel Level {
    get;
  }

  public string Message {
    get;
  }

  public static Notification From(JObject parameters) => new(
      parameters.Value<string>(ParameterNames.LEVEL) == WARN_LEVEL ? NotifyLevel.Warn : NotifyLevel.Info,
      parameters.Value<string>(ParameterNames.MESSAGE) ?? string.Empty);
}
