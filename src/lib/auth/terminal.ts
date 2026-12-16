export const idleSeconds = 15;
export const identity = "terminal-operator";
export const finished = "terminal-finish";

export function clearOperatorSession() {
  sessionStorage.removeItem(identity);
  sessionStorage.removeItem(finished);
}
