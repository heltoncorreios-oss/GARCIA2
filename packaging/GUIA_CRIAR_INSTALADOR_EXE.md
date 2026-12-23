# Guia Prático: Como Gerar o Instalador .EXE (Inno Setup) e Instalar na Rede Local

Este guia ensina o passo a passo para transformar o sistema em um **instalador profissional Windows (`.exe`)** pronto para ser instalado no servidor do cliente e acessado por todos os computadores da loja na rede local.

---

## 1. Pré-Requisitos (Apenas no computador onde você vai gerar o instalador)

1. Ter o **Node.js** instalado (versão 20 ou superior).
2. Baixar e instalar o **Inno Setup** (gratuito e padrão da indústria):
   - Download oficial: [https://jrsoftware.org/isdl.php](https://jrsoftware.org/isdl.php) (baixe a versão estável, ex: Inno Setup 6).

---

## 2. Passo a Passo para Gerar o Instalador `.exe`

### Passo 1: Preparar os arquivos compilados
Abra o terminal do projeto e execute:
```bash
npm run package
```
Esse comando irá:
1. Compilar todo o frontend e o backend do sistema.
2. Criar a pasta `packaging/bundle` com todos os arquivos do servidor e da aplicação prontos para distribuição.

*(Opcional: Se desejar que o instalador já inclua o `node.exe` embutido para a máquina do cliente não precisar de nada instalado, copie o arquivo `node.exe` do seu computador para dentro da pasta `packaging/bundle/`).*

### Passo 2: Compilar com o Inno Setup
1. Abra o programa **Inno Setup Compiler** no Windows.
2. Clique em **File > Open** e selecione o arquivo:
   ```
   packaging/installer.iss
   ```
3. Clique no botão **Build > Compile** (ou aperte `Ctrl + F9`).
4. Em menos de 1 minuto, o Inno Setup vai gerar o executável final na pasta:
   ```
   packaging/output/Instalador_Gestao_Financeira_Setup.exe
   ```

Pronto! Esse arquivo `.exe` é tudo o que você precisa levar no cliente (via pendrive, Google Drive ou link direto).

---

## 3. Como Instalar no Supermercado do Cliente

### No Computador Servidor (ou computador do escritório):
1. Execute o arquivo `Instalador_Gestao_Financeira_Setup.exe`.
2. Siga o assistente: **Avançar > Avançar > Concluir**.
3. O instalador faz tudo automaticamente:
   - Instala em `C:\Arquivos de Programas\GestaoFinanceiraSupermercado`.
   - Cria o atalho na Área de Trabalho e no Menu Iniciar.
   - **Libera automaticamente a porta 3000 no Firewall do Windows** (para os outros PCs conseguirem acessar sem bloqueio).
   - Inicia o sistema e abre o navegador em `http://localhost:3000`.

---

## 4. Como Acessar a Partir de Outros Computadores da Rede Local

Nos outros computadores da loja (Financeiro, Gerente, Caixa, Notebook do Dono):
1. **Não precisa instalar nada!**
2. Basta abrir o Google Chrome ou Microsoft Edge.
3. Digitar o IP do computador servidor:
   ```
   http://192.168.1.100:3000
   ```
   *(Substitua `192.168.1.100` pelo IP real do computador servidor. O próprio servidor mostra esse endereço no terminal ao iniciar).*
4. Fazer login com o usuário correspondente.

---

## 5. Dica de Ouro: Criar Atalho Fácil nos Outros Computadores

Para facilitar para os funcionários que não sabem digitar endereços IP:
1. Na Área de Trabalho do computador do funcionário, clique com o botão direito: **Novo > Atalho**.
2. Cole o endereço: `http://192.168.1.100:3000`
3. Nomeie como: **Gestão Financeira Supermercado**.
4. Pronto! O funcionário só precisará dar dois cliques no ícone para abrir o sistema.

---

## 6. Atualizações Futuras
Quando você lançar uma versão nova do sistema:
- Basta gerar o novo instalador e rodar **apenas no servidor**.
- O instalador foi configurado com a diretiva `onlyifdoesntexist` na pasta `data`, o que garante que **nenhuma conta, movimentação, conciliação ou extrato já cadastrado seja apagado durante a atualização**.
