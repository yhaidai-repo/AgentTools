namespace PowerLoom.Domain.Tasks.Forms.Models;

// The kinds of control an answer form can have; stored as these words in `data.form.fields[].kind`.
public static class FieldKind
{
    public const string Select = "select";

    public const string Multiselect = "multiselect";

    public const string Switch = "switch";

    public const string Checkbox = "checkbox";

    public const string Buttons = "buttons";

    public const string Text = "text";

    public const string Number = "number";

    public static readonly IReadOnlyList<string> All = [Select, Multiselect, Switch, Checkbox, Buttons, Text, Number];

    public static bool IsChoice(string kind) => kind is Select or Multiselect or Buttons;
}
