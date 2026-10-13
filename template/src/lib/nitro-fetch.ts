// what: Nitro fetch types differ from DOM globals; Object.assign installs them without unsafe casts.
import { fetch, Headers, Request, Response } from "react-native-nitro-fetch";

Object.assign(globalThis, { fetch, Headers, Request, Response });
