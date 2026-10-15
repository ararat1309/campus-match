import { useState } from "react";
import { empty, type Profile } from "./model";
export function useProfileEditor(onChange: () => void) {
  const [profile, setProfile] = useState<Profile>({ ...empty });
  const [saved, setSaved] = useState<Profile | null>(null);
  function change<K extends keyof Profile>(key: K, value: Profile[K]) {
    setProfile((p) => ({ ...p, [key]: value }));
    onChange();
  }
  function profileInput() {
    const { registration_complete: _complete, ...input } = profile;
    return input;
  }
  return { profile, setProfile, saved, setSaved, change, profileInput };
}
