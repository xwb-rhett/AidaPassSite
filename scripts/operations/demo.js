// Only served by the loopback preview. Each tab selects its own demo account.
const key = "aidapass.operations.preview";
const account = () => sessionStorage.getItem(key);
document.querySelectorAll("button[data-account]").forEach((button) => {
  button.addEventListener("click", () => {
    sessionStorage.setItem(key, button.dataset.account);
    location.replace("/operations");
  });
});
window.__AIDAPASS_DEMO__ = {
  session() {
    const id = account();
    return {
      user: id
        ? {
            id,
            username: id,
            name: id.slice(4),
            email: "",
            number: null,
            role: "member",
            mfa: false,
          }
        : null,
    };
  },
  headers() {
    const id = account();
    return id ? { Authorization: "Bearer " + id } : {};
  },
  logout() {
    sessionStorage.removeItem(key);
  },
};
