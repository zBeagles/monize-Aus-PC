/** The numbered steps of an import card's "how to export" guide. */
export function GuideSteps({ items }: { items: string[] }) {
  return (
    <ol className="list-decimal space-y-0.5 pl-5">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ol>
  );
}
