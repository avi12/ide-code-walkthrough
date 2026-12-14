using System;
using System.Threading.Tasks;
using Microsoft.VisualStudio.Shell;
using Microsoft.VisualStudio.Threading;

namespace CodeWalkthrough.VisualStudio.Infrastructure;

/// <summary>Starts work a synchronous event handler cannot await, writing any failure to the Output pane.</summary>
internal sealed class BackgroundWork
{
    private const string FaultEventPrefix = "CodeWalkthrough/";

    private readonly JoinableTaskFactory joinableTaskFactory;
    private readonly OutputLog log;

    public BackgroundWork(JoinableTaskFactory joinableTaskFactory, OutputLog log)
    {
        this.joinableTaskFactory = joinableTaskFactory;
        this.log = log;
    }

    public void Start(string description, Func<Task> work) =>
        joinableTaskFactory.RunAsync(async () =>
        {
            try
            {
                await work();
            }
            catch (OperationCanceledException)
            {
                log.Write($"{description} was cancelled");
            }
            catch (Exception exception)
            {
                log.Write($"{description} failed: {exception.Message}");
            }
        }).FileAndForget(FaultEventPrefix + description);
}
