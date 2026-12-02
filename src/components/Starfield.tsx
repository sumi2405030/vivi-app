import './Starfield.css';

export function Starfield() {
  return (
    <div className="starfield" aria-hidden="true">
      <div className="starfield__nebula" />
      <div className="starfield__layer starfield__layer--far" />
      <div className="starfield__layer starfield__layer--near" />
    </div>
  );
}
