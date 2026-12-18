import { useState, type FormEvent } from "react";

export function Login({ message, onSubmit }: { message: string; onSubmit: (pin: string) => void }) {
  const [pin, setPin] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit(pin.trim());
  };
  return (
    <form onSubmit={submit} className="m-auto flex w-[min(100%,360px)] flex-col gap-4 p-6 text-center">
      <h1 className="m-0 text-2xl font-bold">Nnwom remote</h1>
      <label htmlFor="pin">Enter the 4-digit PIN shown on the laptop</label>
      <input
        id="pin"
        value={pin}
        onChange={(event) => setPin(event.target.value)}
        inputMode="numeric"
        pattern="[0-9]{4}"
        maxLength={4}
        autoComplete="off"
        required
        className="rounded-md border border-edge bg-well p-3.5 text-center text-[2.4rem] tracking-[0.5em]"
      />
      <button type="submit" className="key">Connect</button>
      <p role="alert" className="m-0 min-h-[1.2em] text-center text-sm text-warn">{message}</p>
    </form>
  );
}
