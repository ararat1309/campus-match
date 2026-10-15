export type ClubStyle = {
  plate: string | null;
  palette: string;
  pattern?: string;
  emoji?: string | null;
};
export type ClubState = {
  active: boolean;
  expires_at: string | null;
  credits: { superlike: number; rewind: number; instant: number };
  style: ClubStyle | null;
};
export const emptyClub: ClubState = {
  active: false,
  expires_at: null,
  credits: { superlike: 0, rewind: 0, instant: 0 },
  style: null,
};
