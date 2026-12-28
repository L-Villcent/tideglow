// The outermost layer when a block has no return: parts below one another. What to ask next and sources stay outside the sheet
const kids = Array.isArray(props.children) ? props.children : [props.children]
let end = kids.length
const blank = (x) => x == null || x === false || x === true || (typeof x === 'string' && !x.trim())
while (end > 0 && blank(kids[end - 1])) end--
let cut = end
while (cut > 0 && (blank(kids[cut - 1]) || (tg.isEl(kids[cut - 1]) && (kids[cut - 1].tag === Ask || kids[cut - 1].tag === Sources)))) cut--
return <><Stack>{kids.slice(0, cut)}</Stack>{kids.slice(cut, end)}</>
