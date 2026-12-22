import { useState } from "react";

import { TextInput } from "@/components/ui/text-input";

export function NoteInput() {
  const [note, setNote] = useState("");

  return (
    <TextInput label="A field" value={note} onChangeText={setNote} placeholder="Type here — the keyboard is handled" />
  );
}
