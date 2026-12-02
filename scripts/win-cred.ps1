# Windows 자격 증명 관리자(일반 자격 증명) 읽기·쓰기 — scripts/deploy-cafe24.mjs 가 cafe24 SFTP 비밀번호를 저장해 두고 쓴다.
#   get <target>          비밀번호를 표준 출력으로 (없으면 종료 코드 2)
#   set <target> <user>   표준 입력 첫 줄을 비밀번호로 저장 (명령줄 인자에 비밀번호를 넣지 않는다)
#   delete <target>
# 저장 위치: 제어판 > 자격 증명 관리자 > Windows 자격 증명 > 일반 자격 증명 (이 Windows 사용자만 읽을 수 있다)
param([Parameter(Mandatory = $true)][string]$Action, [Parameter(Mandatory = $true)][string]$Target, [string]$User = '')
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class AdiCred {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public struct CREDENTIAL {
    public int Flags; public int Type; public string TargetName; public string Comment;
    public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;
    public int CredentialBlobSize; public IntPtr CredentialBlob; public int Persist;
    public int AttributeCount; public IntPtr Attributes; public string TargetAlias; public string UserName;
  }
  [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern bool CredReadW(string target, int type, int flags, out IntPtr cred);
  [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern bool CredWriteW(ref CREDENTIAL cred, int flags);
  [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern bool CredDeleteW(string target, int type, int flags);
  [DllImport("advapi32.dll")]
  static extern void CredFree(IntPtr p);
  public static string Read(string target) {
    IntPtr p;
    if (!CredReadW(target, 1, 0, out p)) return null;
    try {
      CREDENTIAL c = (CREDENTIAL)Marshal.PtrToStructure(p, typeof(CREDENTIAL));
      return c.CredentialBlobSize > 0 ? Marshal.PtrToStringUni(c.CredentialBlob, c.CredentialBlobSize / 2) : "";
    } finally { CredFree(p); }
  }
  public static void Write(string target, string user, string secret) {
    CREDENTIAL c = new CREDENTIAL();
    c.Type = 1; c.TargetName = target; c.UserName = user; c.Persist = 2; // LOCAL_MACHINE: 이 PC 의 이 사용자에게 계속 남는다
    c.CredentialBlobSize = secret.Length * 2;
    c.CredentialBlob = Marshal.StringToCoTaskMemUni(secret);
    try { if (!CredWriteW(ref c, 0)) throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error()); }
    finally { Marshal.ZeroFreeCoTaskMemUnicode(c.CredentialBlob); }
  }
  public static bool Delete(string target) { return CredDeleteW(target, 1, 0); }
}
'@
switch ($Action) {
  'get' {
    $v = [AdiCred]::Read($Target)
    if ($null -eq $v) { exit 2 }
    [Console]::Out.Write($v)
  }
  'set' {
    $v = [Console]::In.ReadLine()
    if ([string]::IsNullOrEmpty($v)) { Write-Error 'empty'; exit 1 }
    [AdiCred]::Write($Target, $User, $v)
  }
  'delete' { if (-not [AdiCred]::Delete($Target)) { exit 2 } }
  default { Write-Error "unknown action: $Action"; exit 1 }
}
