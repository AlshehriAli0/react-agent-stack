# Product Browser

By Ali.

A product browsing app: search a live catalog, flip between a list and a fast
image grid, favorite things into a draggable, running-total list that's kept
locally and synced online. See [`NOTES.md`](./NOTES.md) for the decisions made
while building it.

This is an [Expo](https://expo.dev) project created with [`create-expo-app`](https://www.npmjs.com/package/create-expo-app).

## Get started

1. Install dependencies

   ```bash
   npm install
   ```

2. Start the app

   ```bash
   npx expo start
   ```

In the output, you'll find options to open the app in a

- [development build](https://docs.expo.dev/develop/development-builds/introduction/)
- [Android emulator](https://docs.expo.dev/workflow/android-studio-emulator/)
- [iOS simulator](https://docs.expo.dev/workflow/ios-simulator/)
- [Expo Go](https://expo.dev/go), a limited sandbox for trying out app development with Expo

You can start developing by editing the files inside the **app** directory. This project uses [file-based routing](https://docs.expo.dev/router/introduction).

## Favorites sync server (optional)

Favorites are always saved on-device first (`AsyncStorage`) — that part works
with zero setup and survives app restarts. Online sync is a small reference
server included in `server/`:

```bash
bun run sync-server   # starts http://localhost:4000
```

The app talks to it via `EXPO_PUBLIC_SYNC_URL` (defaults to
`http://localhost:4000`). That default works from an iOS simulator or web; on
a physical device or Android emulator, set it to your machine's LAN IP, e.g.:

```bash
EXPO_PUBLIC_SYNC_URL=http://192.168.1.23:4000 npx expo start
```

If the sync server is unreachable, the app tells you and keeps working from
the local copy — nothing kept is lost, it just isn't backed up online yet.

## Get a fresh project

When you're ready, run:

```bash
npm run reset-project
```

This command will move the starter code to the **app-example** directory and create a blank **app** directory where you can start developing.

### Other setup steps

- To set up ESLint for linting, run `npx expo lint`, or follow our guide on ["Using ESLint and Prettier"](https://docs.expo.dev/guides/using-eslint/)
- If you'd like to set up unit testing, follow our guide on ["Unit Testing with Jest"](https://docs.expo.dev/develop/unit-testing/)
- Learn more about the TypeScript setup in this template in our guide on ["Using TypeScript"](https://docs.expo.dev/guides/typescript/)

## Learn more

To learn more about developing your project with Expo, look at the following resources:

- [Expo documentation](https://docs.expo.dev/): Learn fundamentals, or go into advanced topics with our [guides](https://docs.expo.dev/guides).
- [Learn Expo tutorial](https://docs.expo.dev/tutorial/introduction/): Follow a step-by-step tutorial where you'll create a project that runs on Android, iOS, and the web.

## Join the community

Join our community of developers creating universal apps.

- [Expo on GitHub](https://github.com/expo/expo): View our open source platform and contribute.
- [Discord community](https://chat.expo.dev): Chat with Expo users and ask questions.
