tg.form = []
return <section className="tg-form" data-tg-form="1" role="group" aria-label={props.title}>
  <div className="tg-qs">{props.children}</div>
  <FormSend label={props.submit ?? props.submitLabel ?? props.button ?? tg.t('send')} />
</section>
