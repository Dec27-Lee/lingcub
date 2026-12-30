' 双击入口（无控制台）：由 wscript 承载，窗口样式 0 = 隐藏，False = 不等它。
' 转调 scripts\launch-ui.mjs：复用已跑的面板，没有就起一个，然后开出浏览器 --app 窗口。
' 用法：wscript lingcub-ui.vbs
Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")
root = fso.GetParentFolderName(WScript.ScriptFullName)
node = "D:\software_in\nodejs\node.exe"
If Not fso.FileExists(node) Then
  ' 没配绝对路径就退回 PATH 里的 node
  node = "node.exe"
End If
sh.CurrentDirectory = root
sh.Run """" & node & """ """ & root & "\scripts\launch-ui.mjs""", 0, False
