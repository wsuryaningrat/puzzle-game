export function getName(): string {
  return localStorage.getItem("puzzle:name") ?? "";
}
export function setName(n: string) {
  localStorage.setItem("puzzle:name", n.trim().slice(0, 24));
}
/** One id per tab, so two tabs on the same device count as two players. */
export function getPid(): string {
  let id = sessionStorage.getItem("puzzle:pid");
  if (!id) {
    id = crypto.randomUUID();
    sessionStorage.setItem("puzzle:pid", id);
  }
  return id;
}
