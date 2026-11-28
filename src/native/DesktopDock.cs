using System;
using System.Runtime.InteropServices;

// Parent this application's own widget above the desktop icon view, not behind it.
// Wallpaper WorkerW parenting would require forwarding mouse input to be interactive.
internal static class DesktopDock {
  private const int StyleIndex = -16;
  private const long ChildStyle = 0x40000000L;
  private const long PopupStyle = 0x80000000L;
  private delegate bool EnumWindowsCallback(IntPtr window, IntPtr argument);
  [StructLayout(LayoutKind.Sequential)] private struct Point { public int X; public int Y; }
  [DllImport("user32.dll")] private static extern IntPtr GetShellWindow();
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string className, string title);
  [DllImport("user32.dll")] private static extern bool EnumWindows(EnumWindowsCallback callback, IntPtr argument);
  [DllImport("user32.dll")] private static extern IntPtr GetParent(IntPtr window);
  [DllImport("user32.dll", SetLastError = true)] private static extern IntPtr SetParent(IntPtr window, IntPtr parent);
  [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW")] private static extern IntPtr GetStyle(IntPtr window, int index);
  [DllImport("user32.dll", EntryPoint = "SetWindowLongPtrW")] private static extern IntPtr SetStyle(IntPtr window, int index, IntPtr value);
  [DllImport("user32.dll")] private static extern bool ScreenToClient(IntPtr window, ref Point point);
  [DllImport("user32.dll")] private static extern bool SetWindowPos(IntPtr window, IntPtr after, int x, int y, int width, int height, uint flags);
  [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
  [DllImport("user32.dll")] private static extern bool IsWindow(IntPtr window);
  [DllImport("user32.dll")] private static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);

  private static IntPtr DesktopHost() {
    IntPtr shell = GetShellWindow();
    if (shell != IntPtr.Zero && FindWindowEx(shell, IntPtr.Zero, "SHELLDLL_DefView", null) != IntPtr.Zero) return shell;
    IntPtr host = IntPtr.Zero;
    EnumWindows(delegate(IntPtr candidate, IntPtr argument) {
      if (FindWindowEx(candidate, IntPtr.Zero, "SHELLDLL_DefView", null) == IntPtr.Zero) return true;
      host = candidate; return false;
    }, IntPtr.Zero);
    if (host == IntPtr.Zero) throw new InvalidOperationException("Windows desktop host is unavailable.");
    return host;
  }

  private static int Main(string[] arguments) {
    try {
      if (arguments.Length < 3) throw new ArgumentException("Missing window owner.");
      SetThreadDpiAwarenessContext(new IntPtr(-4));
      IntPtr window = new IntPtr(long.Parse(arguments[1]));
      uint owner; GetWindowThreadProcessId(window, out owner);
      if (!IsWindow(window) || owner != uint.Parse(arguments[2])) throw new InvalidOperationException("The window owner does not match.");
      long style = GetStyle(window, StyleIndex).ToInt64();
      if (arguments[0] == "detach") {
        SetParent(window, IntPtr.Zero);
        SetStyle(window, StyleIndex, new IntPtr((style & ~ChildStyle) | PopupStyle));
        if (GetParent(window) != IntPtr.Zero) throw new InvalidOperationException("Could not detach desktop window.");
        SetWindowPos(window, IntPtr.Zero, 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0004 | 0x0010 | 0x0020);
        Console.WriteLine("detached"); return 0;
      }
      if (arguments[0] == "probe") {
        Console.WriteLine(GetParent(window) == DesktopHost() ? "attached" : "detached"); return 0;
      }
      if (arguments[0] != "attach" || arguments.Length != 7) throw new ArgumentException("Invalid operation.");
      IntPtr parent = DesktopHost();
      SetStyle(window, StyleIndex, new IntPtr((style & ~PopupStyle) | ChildStyle));
      SetParent(window, parent);
      if (GetParent(window) != parent) {
        SetStyle(window, StyleIndex, new IntPtr(style));
        throw new InvalidOperationException("Could not attach desktop window.");
      }
      Point point = new Point { X = int.Parse(arguments[3]), Y = int.Parse(arguments[4]) };
      ScreenToClient(parent, ref point);
      if (!SetWindowPos(window, IntPtr.Zero, point.X, point.Y, int.Parse(arguments[5]), int.Parse(arguments[6]), 0x0010 | 0x0020 | 0x0040)) throw new InvalidOperationException("Could not position desktop window.");
      Console.WriteLine("attached"); return 0;
    } catch (Exception error) { Console.Error.WriteLine(error.Message); return 1; }
  }
}
