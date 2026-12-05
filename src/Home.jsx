import {useEffect, useState} from 'react';
import {api} from './api.js';
import {donePercent} from './percent.js';

const count = (value) => value.toLocaleString('pt-BR');

function Meter({done, total, ...props}) {
  return <span className="meter" {...props}><span style={{width: `${total ? (done / total) * 100 : 0}%`}} /></span>;
}

function Home({onOpenOwner}) {
  const [state, setState] = useState({status: 'loading'});
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    api('/api/summary')
      .then((summary) => { if (active) setState({status: 'ready', summary}); })
      .catch((error) => { if (active) setState({status: 'error', message: error.message}); });
    return () => { active = false; };
  }, [attempt]);

  const retry = () => {
    setState({status: 'loading'});
    setAttempt((value) => value + 1);
  };

  if (state.status === 'loading') {
    return <main className="home home-status"><div className="loader" /><p>Carregando o progresso…</p></main>;
  }
  if (state.status === 'error') {
    return <main className="home home-status">
      <h2>Não foi possível carregar o progresso</h2>
      <p>{state.message}</p>
      <button className="button" onClick={retry}>Tentar de novo</button>
    </main>;
  }

  const {total, done, remaining, lastWeek, people, unassigned} = state.summary;
  if (!total) {
    return <main className="home home-status">
      <h2>Nenhum clipe encontrado</h2>
      <p>Confira se o dataset foi extraído em <code>dataset_root/</code> ou na pasta indicada em <code>DATASET_ROOT</code>.</p>
    </main>;
  }

  const percent = donePercent(done, total);
  const stats = [
    {label: 'Concluídos', value: done},
    {label: 'Faltam', value: remaining},
    {label: 'Total de clipes', value: total},
    {label: 'Últimos 7 dias', value: lastWeek, hint: 'clipes marcados como concluídos'},
  ];

  return <main className="home">
    <div className="home-content">
      <section className="panel home-hero">
        <div className="home-hero-top">
          <div>
            <span className="eyebrow">PROGRESSO DO DATASET</span>
            <p className="home-figure"><span>Faltam</span>{100 - percent}%</p>
          </div>
          <p className="home-hero-detail">
            <strong>{percent}% concluído</strong>
            <span>{count(done)} de {count(total)} clipes concluídos</span>
          </p>
          <a className="button primary" href="#editor">Abrir editor</a>
        </div>
        <Meter
          done={done} total={total} role="progressbar" aria-label="Clipes concluídos"
          aria-valuemin={0} aria-valuemax={total} aria-valuenow={done}
        />
      </section>

      <dl className="home-stats">
        {stats.map(({label, value, hint}) => <div className="panel home-stat" key={label}>
          <dt>{label}</dt>
          <dd>{count(value)}{hint && <small>{hint}</small>}</dd>
        </div>)}
      </dl>

      <section className="panel home-ranking">
        <div className="home-section-title"><span className="eyebrow">RANKING</span><h2>Quem já rotulou mais</h2></div>
        {people.length ? <ol className="rank-list">
          {people.map((person) => {
            const position = people.findIndex((other) => other.done === person.done) + 1;
            const share = donePercent(person.done, person.total);
            return <li key={person.author}>
              <button className="rank-row" onClick={() => onOpenOwner(person.author)} title={`Abrir os clipes de ${person.author} no editor`}>
                <span className="rank-position">{position}º</span>
                <span className="rank-name">{person.author}</span>
                <span
                  className="rank-bar"
                  title={`${count(person.done)} de ${count(person.total)} clipes concluídos (${share}%), ${count(person.lastWeek)} nos últimos 7 dias`}
                ><Meter done={person.done} total={person.total} aria-hidden="true" /></span>
                <span className="rank-figures">{count(person.done)} de {count(person.total)}</span>
                <span className="rank-percent">{share}%</span>
                <span className="rank-open" aria-hidden="true">›</span>
              </button>
            </li>;
          })}
        </ol> : <p className="home-muted">Ninguém tem faixa em <code>merge/assignments.json</code>.</p>}
        {unassigned.total > 0 && <p className="home-muted">
          {count(unassigned.total)} clipes sem responsável, {count(unassigned.done)} deles concluídos.
        </p>}
      </section>

      <p className="home-note">
        Os números vêm do dataset deste computador. O trabalho das outras pessoas só aparece aqui
        depois que os pacotes delas são importados com <code>npm run import</code>.
      </p>
    </div>
  </main>;
}

export default Home;
