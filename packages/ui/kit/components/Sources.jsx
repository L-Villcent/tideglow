const items = tg.items(props, 'links').filter((x) => x.link), site = (u) => (/^https?:\/\/(?:www\.)?([^/]+)/.exec(String(u)) ?? [])[1] ?? ''
return <ul className="tg-src">{items.map((x, i) => <li key={i}><button type="button" data-tg-open={String(x.link)}><b>{x.title}</b><small>{x.site ?? site(x.link)}</small></button></li>)}</ul>
