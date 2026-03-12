const rootElement = document.querySelector("#root");

if (!rootElement) {
  throw new Error("Expected #root element for the web app entrypoint.");
}

rootElement.innerHTML = `
  <main>
    <h1>Voidgrid</h1>
    <p>Dark-mode Kanban MVP scaffold is ready.</p>
  </main>
`;
