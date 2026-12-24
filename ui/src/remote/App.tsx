import { useEffect, useMemo, useState } from "react";
import { ApiError, remoteApi } from "../lib/api";
import { Login } from "./Login";
import { safeStorage } from "../lib/safeStorage";
import { Remote } from "./Remote";

const PIN_KEY = "nnwom-pin";

/** The PIN gate: shows the remote once the laptop accepts the PIN. */
export function App() {
  const [pin, setPin] = useState(() => safeStorage.get(PIN_KEY) ?? "");
  const [signedIn, setSignedIn] = useState(false);
  const [checking, setChecking] = useState(Boolean(pin));
  const [message, setMessage] = useState("");
  const api = useMemo(() => remoteApi(pin), [pin]);

  useEffect(() => {
    if (!pin) return;
    let current = true;
    api
      .post("check")
      .then(() => {
        if (!current) return;
        safeStorage.set(PIN_KEY, pin);
        setSignedIn(true);
      })
      .catch((error: ApiError) => current && setMessage(error.message))
      .finally(() => current && setChecking(false));
    return () => {
      current = false;
    };
  }, [api, pin]);

  if (signedIn) {
    return (
      <Remote
        api={api}
        onLoggedOut={(text) => {
          setSignedIn(false);
          setPin("");
          setMessage(text);
        }}
      />
    );
  }
  if (checking) return null;
  return (
    <Login
      message={message}
      onSubmit={(next) => {
        setMessage("");
        setChecking(true);
        setPin(next);
      }}
    />
  );
}
