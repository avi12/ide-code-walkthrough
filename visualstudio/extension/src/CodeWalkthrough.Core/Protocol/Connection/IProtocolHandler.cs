using System.Threading.Tasks;
using Newtonsoft.Json.Linq;

namespace CodeWalkthrough.Core.Protocol;

/// <summary>Receives what the other side sends. Throw <see cref="UnknownMethodException"/> for an unknown method.</summary>
public interface IProtocolHandler {
  Task HandleNotificationAsync(string method, JObject parameters);

  Task<JToken?> HandleRequestAsync(string method, JObject parameters);
}
