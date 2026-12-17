# YouTube MP3 / MP4

App Electron para baixar vídeos do YouTube, converter para MP3 ou salvar em MP4 Full HD (H.264 + AAC) e salvar diretamente na pasta de mídia do Holyrics.

## Executar

```powershell
npm start
```

## Gerar instalador

```powershell
npm run dist
```

Os arquivos ficam em `dist/`:

- `YouTube-MP3-Setup-X.Y.Z.exe` (instalador)
- `YouTube-MP3-Portable-X.Y.Z.exe` (portátil)

## Atualizações pelo GitHub

Repositório: https://github.com/eversonfranco-rgb/youtube-mp3

O app verifica automaticamente as releases do GitHub ao abrir. Quando há versão nova, clique em **Atualizar agora**: ele baixa, instala silenciosamente e reinicia o app sozinho.

O arquivo baixado fica em `%APPDATA%\YouTube MP3\updates\`. Se preferir fazer manualmente, use **Baixar apenas** e depois **Instalar manualmente** ou **Abrir arquivo baixado**.

### Como publicar uma correção nova

1. Mude a versão em `package.json` e `package-lock.json` (ex.: `1.1.2` → `1.1.3`).
2. Faça o commit e o push:

   ```powershell
   git add -A
   git commit -m "v1.1.3: descrição da correção"
   git push
   ```

3. Crie e envie a tag com a mesma versão:

   ```powershell
   git tag v1.1.3
   git push origin v1.1.3
   ```

4. O GitHub Actions (`release.yml`) compila o Windows, cria a release e anexa os `.exe`.
5. Se preferir publicar manualmente a partir do seu PC, rode:

   ```powershell
   npm run dist
   powershell -ExecutionPolicy Bypass -File scripts\publish-release.ps1
   ```

6. Ao abrir o app, ele avisa que existe versão nova e oferece **Atualizar agora** (download + instalação + reinício automáticos).

> Se o repositório mudar, abra a seção **Atualizações**, informe `owner/repo` ou a URL do GitHub e clique em **Salvar**.

## Holyrics

Marque **Salvar na pasta do Holyrics** e clique em **Detectar**. Se não encontrar automaticamente, informe a pasta base (por exemplo `C:\Holyrics\Holyrics`). O app cria/usa as subpastas de áudio ou vídeo corretas.

## Codec de vídeo

Os downloads em MP4 priorizam **H.264 (avc1) + AAC**, com `faststart`, para funcionar em Holyrics, Windows Media Player e projetores. Após o download, o app mostra a compatibilidade verificada no card do job.
