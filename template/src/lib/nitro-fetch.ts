import { fetch, Headers, Request, Response } from "react-native-nitro-fetch";

// why: nitro's types are not structurally assignable to the DOM globals, so
// assigning these one by one needs four casts. This needs none.
Object.assign(globalThis, { fetch, Headers, Request, Response });
