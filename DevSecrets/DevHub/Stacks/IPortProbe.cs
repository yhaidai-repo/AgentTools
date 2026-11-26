namespace DevSecrets.DevHub.Stacks;

public interface IPortProbe
{
    bool IsListening(int port);
}
