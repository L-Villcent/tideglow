// Things inside things: folders, kinds, teams. Whatever has something below it can be folded
const [shut, set] = useState({})
const draw = (list, path) => <ul>{list.map((x, i) => { const k = path + '/' + i, kids = Array.isArray(x.kids) ? x.kids.filter((c) => c != null).map(tg.item) : [], open = !shut[k]; return <li key={i} data-tone={x.tone}>
  <div className="tg-tr-r" data-fold={kids.length > 0} {...(kids.length ? { role: 'button', tabIndex: 0, 'aria-expanded': open, onClick: () => set({ ...shut, [k]: open }) } : {})}>{kids.length > 0 ? <Icon name={open ? 'chevron-down' : 'chevron-right'} size={14} /> : <i />}{x.icon && <Icon name={x.icon} size={15} />}<b>{x.title}</b>{x.text && <small>{x.text}</small>}{x.value != null && <em>{tg.val(x.value, x.unit)}</em>}{x.mark && <Badge tone={x.tone}>{x.mark}</Badge>}</div>
  {kids.length > 0 && open && draw(kids, k)}</li> })}</ul>
return <div className="tg-tree">{props.title && <h4 className="tg-h">{props.title}</h4>}{draw(tg.items(props, 'nodes'), '')}</div>
