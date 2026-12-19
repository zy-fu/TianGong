using System;
using System.Linq;
using System.IO;
using System.Text;
using System.Drawing;
using System.Windows.Forms;
using System.Diagnostics;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Reflection;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
[assembly:AssemblyTitle("天工")]
[assembly:AssemblyDescription("天工 · 本地开发工作台")]
[assembly:AssemblyVersion("4.0.0.0")]
[assembly:AssemblyFileVersion("4.0.0.0")]
[assembly:AssemblyInformationalVersion("4.0.0")]

internal static class Desktop {
  [STAThread] static int Main(string[] args){
    bool localCheck=args.Contains("--verify-installed");
    bool test=args.Contains("--smoke-test")||localCheck,first;
    string suffix;
    using(var hash=System.Security.Cryptography.SHA256.Create()){
      var location=AppDomain.CurrentDomain.BaseDirectory.ToUpperInvariant();
      suffix="."+BitConverter.ToString(hash.ComputeHash(Encoding.UTF8.GetBytes(location)),0,10)+(test&&!localCheck?".Test":"");
    }
    using(var mutex=new Mutex(true,@"Local\TianGong.Studio"+suffix,out first))
    using(var focus=new EventWaitHandle(false,EventResetMode.AutoReset,@"Local\TianGong.Focus"+suffix)){
      if(!first){if(test)return 2;focus.Set();return 0;}
      Application.EnableVisualStyles();
      Application.SetCompatibleTextRenderingDefault(false);
      using(var form=new Studio(test,focus,localCheck)){
        Application.Run(form);
        return form.Result;
      }
    }
  }
}

internal class Studio : Form {
  readonly WebView2 view=new WebView2();
  readonly string root=AppDomain.CurrentDomain.BaseDirectory;
  readonly bool test,installed;
  readonly NotifyIcon tray=new NotifyIcon();
  readonly System.Windows.Forms.Timer timer=new System.Windows.Forms.Timer();
  readonly Label loading=new Label();
  Process service;
  Uri address;
  bool shutting,ready,checking;
  internal int Result=0;
  internal Studio(bool smoke, EventWaitHandle focus,bool localCheck){
    test=smoke;installed=localCheck;
    Text="天工 · 开发工作台";
    if(test)Directory.CreateDirectory(Path.Combine(root,"artifacts"));
    Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
    AutoScaleMode=AutoScaleMode.None;
    var screen=Screen.PrimaryScreen.WorkingArea;
    using(var graphics=Graphics.FromHwnd(IntPtr.Zero)){
      var scale=graphics.DpiX/96f;
      MinimumSize=new Size(Math.Min((int)(850*scale),screen.Width-20),Math.Min((int)(590*scale),screen.Height-20));
      Size=new Size(Math.Min((int)(1460*scale),screen.Width-60),Math.Min((int)(934*scale),screen.Height-60));
    }
    StartPosition=FormStartPosition.CenterScreen;
    BackColor=Color.FromArgb(247,247,242);
    if(test){ShowInTaskbar=false;Opacity=0;}
    loading.Dock=DockStyle.Fill;
    loading.Text="天工　·　正在打开工作台";
    loading.Font=new Font("Microsoft YaHei UI",17);
    loading.ForeColor=Color.FromArgb(27,67,46);
    loading.TextAlign=ContentAlignment.MiddleCenter;
    view.Dock=DockStyle.Fill;
    view.DefaultBackgroundColor=BackColor;
    Controls.Add(view);Controls.Add(loading);
    timer.Interval=400;
    timer.Tick+=(o,e)=>{if(focus.WaitOne(0))RestoreWindow();};
    timer.Start();
    tray.Text="天工";
    tray.Icon=Icon;
    tray.DoubleClick+=(o,e)=>RestoreWindow();
    tray.BalloonTipClicked+=(o,e)=>RestoreWindow();
    Resize+=(o,e)=>{if(!test)tray.Visible=WindowState==FormWindowState.Minimized;};
    Shown+=async (o,e)=>{try{await Boot();}catch(Exception ex){Fail(ex.Message);}};
    FormClosing+=OnClosingRequest;
    FormClosed+=(o,e)=>{timer.Dispose();tray.Dispose();if(service!=null)service.Dispose();};
  }
  void RestoreWindow(){
    if(WindowState==FormWindowState.Minimized)WindowState=FormWindowState.Normal;
    Show();Activate();BringToFront();
  }
  void Fail(string message){
    if(shutting)return;
    Result=1;
    if(test)File.WriteAllText(Path.Combine(root,"artifacts","native-failure.txt"),message);
    else MessageBox.Show(this,message,"天工无法继续运行",MessageBoxButtons.OK,MessageBoxIcon.Warning);
    ready=false;
    Close();
  }
  async Task Boot(){
    var node=Path.Combine(root,"runtime","node.exe");
    if(!File.Exists(node)){
      var paths=(Environment.GetEnvironmentVariable("PATH")??"").Split(';');
      var system=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),"nodejs","node.exe");
      node=File.Exists(system)?system:paths.Select(x=>x.Trim().Trim('"'))
        .Where(x=>x.Length>=3&&Char.IsLetter(x[0])&&x[1]==':'&&(x[2]=='\\'||x[2]=='/')&&x.IndexOfAny(Path.GetInvalidPathChars())<0)
        .Select(x=>Path.Combine(x,"node.exe")).FirstOrDefault(File.Exists);
    }
    if(String.IsNullOrEmpty(node))throw new Exception("没有找到 Node.js 24 或更高版本。请检查 runtime 文件夹或系统 PATH。");
    var info=new ProcessStartInfo(node,"--no-warnings server.mjs --desktop"+(test&&!installed?" --test-mode":""));
    info.WorkingDirectory=root;
    info.UseShellExecute=false;
    info.CreateNoWindow=true;
    info.RedirectStandardInput=true;
    info.RedirectStandardOutput=true;
    info.RedirectStandardError=true;
    info.StandardOutputEncoding=Encoding.UTF8;
    info.StandardErrorEncoding=Encoding.UTF8;
    info.EnvironmentVariables.Remove("NODE_OPTIONS");
    info.EnvironmentVariables.Remove("NODE_PATH");
    if(test){
      info.EnvironmentVariables["PATH"]=String.Join(";",(info.EnvironmentVariables["PATH"]??"").Split(';').Where(x=>x.IndexOf(@"WindowsApps\OpenAI.",StringComparison.OrdinalIgnoreCase)<0));
    }
    service=Process.Start(info);
    var stderr=service.StandardError.ReadToEndAsync();
    var line=service.StandardOutput.ReadLineAsync();
    if(await Task.WhenAny(line,Task.Delay(25000))!=line)throw new Exception("本地服务启动超时。请再次打开天工。");
    string url=await line;
    if(String.IsNullOrEmpty(url)||!Uri.TryCreate(url,UriKind.Absolute,out address)||address.Scheme!="http"||address.Host!="127.0.0.1"){
      var msg=stderr.IsCompleted?stderr.Result:"本地服务未启动，请检查运行目录。";
      throw new Exception(msg.Length>500?msg.Substring(0,500):msg);
    }
    service.EnableRaisingEvents=true;
    service.Exited+=(o,e)=>{if(!shutting&&IsHandleCreated)BeginInvoke((Action)(()=>Fail("天工本地服务已结束，请重新打开。")));};
    var profile=Path.Combine(root,test?"trial":"data",test?"smoke-profile":"WebView2");
    var env=await CoreWebView2Environment.CreateAsync(null,profile,null);
    await view.EnsureCoreWebView2Async(env);
    var core=view.CoreWebView2;
    core.Settings.AreDefaultContextMenusEnabled=false;
    core.Settings.AreDevToolsEnabled=false;
    core.Settings.IsStatusBarEnabled=false;
    core.Settings.IsZoomControlEnabled=true;
    core.Settings.IsPasswordAutosaveEnabled=false;
    core.Settings.IsGeneralAutofillEnabled=false;
    core.NewWindowRequested+=(o,e)=>{e.Handled=true;};
    core.DownloadStarting+=(o,e)=>{e.Cancel=true;};
    core.NavigationStarting+=(o,e)=>{if(!Local(e.Uri))e.Cancel=true;};
    core.PermissionRequested+=(o,e)=>{e.State=CoreWebView2PermissionState.Deny;};
    core.WebMessageReceived+=(o,e)=>{
      if(!Local(e.Source)||test)return;
      var msg=e.TryGetWebMessageAsString();
      if(msg=="folder"){
        using(var dlg=new FolderBrowserDialog()){
          dlg.Description="选择项目文件夹";
          dlg.ShowNewFolderButton=false;
          if(dlg.ShowDialog(this)==DialogResult.OK)
            core.PostWebMessageAsJson(new JavaScriptSerializer().Serialize(new { folder=dlg.SelectedPath }));
        }
      }else if(msg.StartsWith("notice:")&&WindowState==FormWindowState.Minimized){
        tray.ShowBalloonTip(5000,"天工",msg.Substring(7),ToolTipIcon.Info);
      }
    };
    core.NavigationCompleted+=async(o,e)=>{
      try{
        if(!e.IsSuccess)throw new Exception("无法显示工作台。请检查 WebView2 运行环境。");
        loading.Hide();
        ready=true;view.Focus();
        if(test)await Verify();
      }catch(Exception ex){Fail(ex.Message);}
    };
    core.Navigate(url);
  }
  bool Local(string url){
    Uri parsed;
    return Uri.TryCreate(url,UriKind.Absolute,out parsed)&&parsed.Scheme==address.Scheme&&parsed.Host==address.Host&&parsed.Port==address.Port;
  }
  async Task Verify(){
    for(int i=0;i<80;i++){
      await Task.Delay(175);
      var ok=await view.CoreWebView2.ExecuteScriptAsync("!!document.querySelector('.hero') && Array.from(document.images).every(x=>x.complete&&x.naturalWidth>0)");
      if(ok!="true")continue;
      var summary=await view.CoreWebView2.ExecuteScriptAsync("({title:document.title,members:Array.from(document.querySelectorAll('.member h3'),x=>x.innerText),width:innerWidth,overflow:document.body.scrollWidth>innerWidth})");
      var shotName=installed?"desktop-home":"native";
      File.WriteAllText(Path.Combine(root,"artifacts",shotName+".json"),summary);
      using(var shot=File.Create(Path.Combine(root,"artifacts",shotName+".png")))await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,shot);
      Close();return;
    }
    throw new Exception("桌面窗口未显示完整首页。");
  }
  async void OnClosingRequest(object sender,FormClosingEventArgs e){
    if(shutting)return;
    e.Cancel=true;
    if(checking)return;
    checking=true;
    try{
      if(service!=null&&!service.HasExited&&ready&&!test&&e.CloseReason==CloseReason.UserClosing){
        service.StandardInput.WriteLine("status");
        service.StandardInput.Flush();
        var query=service.StandardOutput.ReadLineAsync();
        var state=await Task.WhenAny(query,Task.Delay(2200))==query?query.Result:"unknown";
        if(state!="0"){
          string prompt=state=="scheduled"
            ?"还有任务在等待额度恢复。选择「是」最小化并按计划继续。选择「否」退出，退出期间不会执行，重新打开时将核对恢复时间。"
            :"有任务尚未结束。选择「是」最小化并继续运行，选择「否」停止任务并退出。";
          var result=MessageBox.Show(this,prompt,"天工",MessageBoxButtons.YesNoCancel,MessageBoxIcon.Question);
          if(result==DialogResult.Yes){WindowState=FormWindowState.Minimized;return;}
          if(result==DialogResult.Cancel)return;
        }
      }
      shutting=true;
      if(service!=null&&!service.HasExited){
        service.StandardInput.WriteLine("quit");service.StandardInput.Flush();
        await Task.Run(()=>service.WaitForExit(10000));
        if(!service.HasExited)service.Kill();
      }
    }catch{shutting=true;}
    finally{checking=false;if(shutting&&IsHandleCreated)BeginInvoke((Action)(()=>Close()));}
  }
}
