# React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.

## Android APK

Veltrix can be packaged as a Trusted Web Activity (TWA) APK that opens the hosted Veltrix PWA at `https://veltrix-lite.vercel.app/`. The APK needs an internet connection and displays the latest website version after it is deployed.

- Run `npm run android:init` once to create the Android wrapper from the public web manifest.
- Run `npm run android:build` to create `android-twa/app-release-signed.apk` and copy it to `public/downloads/veltrix.apk`, which is linked by the Landing and Dashboard download buttons.
- To install or share the APK, send `app-release-signed.apk` to an Android device, open it, and approve “Install unknown apps” for the receiving app if Android asks.
- Keep the signing keystore and its passwords backed up securely; the same key is required to sign future APK updates. This build's keystore is outside the repository at `%LOCALAPPDATA%/VeltrixBuildTools/signing/veltrix-release.p12`; generated APK/AAB files and keystores are excluded from Git.
- Deploy the latest PWA assets and `public/.well-known/assetlinks.json` to `https://veltrix-lite.vercel.app/` before sharing the APK. The Digital Asset Links file verifies the signed app so Android can open it as a full-screen TWA without browser controls.
