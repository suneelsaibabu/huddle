// The person's own profile picture, for every avatar of theirs in the app. The app model sets it; avatars read it.
let mine: string | undefined;
export const showMyPhoto = (uri?: string) => { mine = uri || undefined; };
export const myPhoto = () => mine;
