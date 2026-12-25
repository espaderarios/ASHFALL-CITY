export function ObjectivePanel({ completed = false }: { completed?: boolean }) {
  return (
    <section className="objective-panel" aria-label="Current objective">
      <span className="eyebrow">{completed ? "OBJECTIVE COMPLETE" : "CURRENT OBJECTIVE"}</span>
      <strong>{completed ? "You made contact" : "Find a way into the city"}</strong>
      <p>
        {completed
          ? "The fixer knows you are here. Your first contact in Ashfall City is established."
          : <>Follow the glowing amber marker near the bus terminal. Walk close to the contact and press <kbd>E</kbd> to talk.</>}
      </p>
      <div className="objective-progress">
        <span style={{ width: completed ? "100%" : "15%" }} />
      </div>
      <small>{completed ? "OLD TOWN · CONTACT ESTABLISHED" : "OLD TOWN · CONTACT WAITING"}</small>
    </section>
  );
}
