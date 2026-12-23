; Script do Instalador Inno Setup para Gestão Financeira Supermercado
; Permite instalar o servidor em 1 máquina e acessar de qualquer computador na rede local

#define MyAppName "Gestão Financeira Supermercado"
#define MyAppVersion "1.0.0"
#define MyAppPublisher "Sistemas Financeiros"
#define MyAppExeName "iniciar-servidor.bat"

[Setup]
AppId={{D37E84B1-29C4-4B9F-8AE1-82B512F9E82C}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
DefaultDirName=C:\GestaoFinanceiraSupermercado
DefaultGroupName={#MyAppName}
AllowNoIcons=yes
OutputDir=output
OutputBaseFilename=Instalador_Gestao_Financeira_Setup
Compression=lzma2/ultra64
SolidCompression=yes
WizardStyle=modern
PrivilegesRequired=admin
ArchitecturesInstallIn64BitMode=x64compatible
DisableProgramGroupPage=auto
CloseApplications=yes

[Languages]
Name: "brazilianportuguese"; MessagesFile: "compiler:Languages\BrazilianPortuguese.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked
Name: "startupicon"; Description: "Iniciar o servidor automaticamente ao ligar o Windows"; GroupDescription: "Inicialização Automática:"; Flags: unchecked

[Files]
; Arquivos do servidor e aplicação compilada
Source: "bundle\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs; Excludes: "data\*,data"

; Pasta de banco de dados e dados locais - NUNCA SOBRESCREVE SE JÁ EXISTIR (Preserva todos os dados do cliente em atualizações)
Source: "bundle\data\*"; DestDir: "{app}\data"; Flags: onlyifdoesntexist uninsneveruninstall recursesubdirs createallsubdirs

[Icons]
Name: "{group}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; WorkingDir: "{app}"
Name: "{group}\Parar Servidor"; Filename: "{app}\parar-servidor.bat"; WorkingDir: "{app}"
Name: "{group}\{cm:UninstallProgram,{#MyAppName}}"; Filename: "{uninstallexe}"
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; WorkingDir: "{app}"; Tasks: desktopicon
Name: "{userstartup}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; WorkingDir: "{app}"; Tasks: startupicon

[Run]
; Libera automaticamente a porta 3000 no Firewall do Windows para permitir acesso de outros PCs na rede local
Filename: "netsh"; Parameters: "advfirewall firewall add rule name=""Gestao Financeira Supermercado (Porta 3000)"" dir=in action=allow protocol=TCP localport=3000 profile=any"; Flags: runhidden; StatusMsg: "Configurando regras de rede e firewall..."

; Opção para iniciar o sistema ao concluir a instalação
Filename: "{app}\{#MyAppExeName}"; Description: "Abrir a Gestão Financeira agora"; Flags: shellexec postinstall skipifsilent nowait

[UninstallRun]
; Remove regra do firewall na desinstalação
Filename: "netsh"; Parameters: "advfirewall firewall delete rule name=""Gestao Financeira Supermercado (Porta 3000)"""; Flags: runhidden
; Encerra instâncias em execução
Filename: "taskkill"; Parameters: "/f /im node.exe /fi ""WINDOWTITLE eq Servidor Financeiro*"""; Flags: runhidden
