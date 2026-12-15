# Laboratorul 13 – Evenimente și cozi de mesaje (RabbitMQ)

Rentify folosește trei mecanisme de comunicare, fiecare pentru alt scop:

| Mecanism | Unde | În Rentify |
|---|---|---|
| Publish/Subscribe în proces | `servicii/evenimente.js` | `anunt.aprobat` → consumatori: anunțarea celorlalte instanțe, emailul către proprietar, jurnalul adminului |
| Coadă de mesaje (comandă) | coada `comenzi.email` | `TrimiteChitanta` → procesată de Worker (`scripts/worker-email.js`) |
| Publish/Subscribe prin broker | exchange-ul fanout `evenimente.anunturi` | `AnuntAprobat` / `AnuntRespins` → fiecare instanță a aplicației își golește cache-ul anunțurilor |

RabbitMQ rulează local, în Docker Desktop. Este **opțional**: fără el (sau cu brokerul oprit), aplicația merge mai
departe și execută comanda direct. Plata unui abonament nu depinde de broker.

## 1. Evenimentul și comanda alese

**Eveniment: anunț aprobat (`anunt.aprobat`, trimis mai departe ca `AnuntAprobat`).** Descrie un fapt deja petrecut:
adminul a aprobat anunțul, iar aprobarea e salvată în baza de date. Numele e la timpul trecut. Serviciul care îl
publică (`servicii/anunturiAdmin.js`) nu știe cine ascultă. Pot asculta oricâți consumatori, iar fiecare are o
singură responsabilitate:

| Prioritate | Consumator | Ce face |
|---|---|---|
| 0 | `anunta-instantele` | trimite evenimentul în RabbitMQ (exchange fanout), ca toate instanțele să-și golească cache-ul |
| 1 | `email-proprietar` | îi trimite proprietarului emailul cu decizia |
| 2 | `jurnal-admin` | scrie decizia în jurnalul adminului |

Un consumator care eșuează este scris în log și nu îi oprește pe ceilalți. Aprobarea rămâne valabilă și dacă emailul
nu pleacă.

**Comandă: `TrimiteChitanta`.** Este o cerere adresată unui singur destinatar: „trimite chitanța pentru această
plată”. Numele e la imperativ. Trimiterea unui email poate dura câteva secunde sau poate eșua, iar utilizatorul care
a plătit nu trebuie să aștepte după ea. După ce plata e salvată, aplicația pune comanda în coada `comenzi.email` și
răspunde imediat. Worker-ul, un program separat, o ia din coadă și trimite emailul.

Comanda conține tot ce îi trebuie Worker-ului: destinatarul și datele plății. Worker-ul nu mai citește baza de date.

## 2. Cum se rulează

```
docker run -d --name rentify-rabbitmq --hostname rentify -p 127.0.0.1:5672:5672 -p 127.0.0.1:15672:15672 -v rentify_rabbitmq:/var/lib/rabbitmq rabbitmq:4-management
```

- În `.env`: `RABBITMQ_URL="amqp://guest:guest@localhost:5672"`.
- Interfața de administrare: http://localhost:15672 (`guest` / `guest`).
- Worker-ul se pornește cu `npm run worker`. Cu `npm run worker -- --intarziere 2000`, fiecare comandă durează 2 secunde.
- Comenzi de test se trimit cu `npm run mesaje:test -- 6 --gresita`: 6 comenzi și una necunoscută. Comenzile de test
  nu trimit emailuri reale.

Coada `comenzi.email` e durabilă, iar mesajele sunt persistente. Brokerul confirmă fiecare mesaj primit (publisher
confirms). Worker-ul folosește `prefetch(1)` și confirmă manual (`ack`), doar după ce emailul a plecat. O comandă
care nu poate fi executată e respinsă fără repunere (`nack`, `requeue: false`). RabbitMQ o mută prin exchange-ul
`comenzi.email.dlx` în coada `comenzi.email.esuate` (DLQ).

## 3. Capturi din interfața de administrare RabbitMQ

![Cozile: comenzi.email și DLQ-ul comenzi.email.esuate](lab13/cozi.png)

![Exchange-ul evenimente.anunturi, cu cozile celor două instanțe](lab13/exchange.png)

![O comandă greșită, ajunsă în DLQ](lab13/dlq.png)

## 4. Răspunsuri la întrebări

Observațiile de mai jos sunt din rulări reale pe RabbitMQ 4.4.1.

### Exercițiul 2: coada de comenzi

**Două Worker-e și 6 comenzi. Cum se împart mesajele?**
Pe rând (round-robin): primul Worker a primit comenzile 1, 3 și 5, al doilea 2, 4 și 6. Este tiparul *competing
consumers*: o comandă ajunge la un singur Worker. Cu `prefetch(1)`, un Worker nu primește o comandă nouă până nu o
termină pe cea curentă, deci un Worker lent nu adună comenzi pe care nu le poate procesa.

**Ambele Worker-e oprite, se trimit câteva comenzi. Ce se vede în Queues → comenzi.email? Ce se întâmplă la repornire?**
Comenzile rămân în coadă: `Ready: 3`, `Consumers: 0`. Nu se pierde nimic. Am repornit și containerul RabbitMQ:
comenzile erau tot acolo, pentru că și coada, și mesajele sunt persistente. La pornirea unui Worker, acesta le-a
procesat imediat pe toate trei.

**Un Worker oprit în timpul procesării, înainte de ack. Ce se întâmplă cu mesajul?**
Cât timp Worker-ul lucra, mesajul apărea ca `Unacked: 1`. După oprirea lui forțată (fără ack), RabbitMQ l-a pus
înapoi în coadă și l-a dat următorului Worker, marcat `redelivered`. Worker-ul a scris în consolă „LIVRATĂ DIN NOU”.
Mesajul nu se pierde, dar poate fi procesat de două ori: dacă emailul plecase deja, chitanța ar ajunge de două ori.
Asta e garanția *at-least-once*. Comanda are un id stabil (`chitanta-<referința plății>`), cu care s-ar putea
recunoaște o comandă deja făcută. Această verificare nu e implementată.

### Exercițiul 3: publish/subscribe prin broker

**Ce se întâmplă dacă ambele instanțe folosesc aceeași coadă, cu nume fix? Care e legătura cu Exercițiul 2?**
Am încercat cu două instanțe pe aceeași coadă legată la exchange și 4 evenimente: prima a primit evenimentele 1 și 3,
a doua 2 și 4. Coada devine o coadă de lucru, cu *competing consumers*, exact ca la Exercițiul 2. Fiecare eveniment
ajunge la o singură instanță, deci cealaltă rămâne cu cache-ul vechi. Pentru publish/subscribe, fiecare instanță
trebuie să aibă coada ei. De aceea aplicația cere o coadă exclusivă, cu nume dat de broker (`amq.gen-...`), ștearsă
automat când instanța se oprește. Cu două instanțe pornite, exchange-ul `evenimente.anunturi` are două legături, iar
la o aprobare ambele instanțe și-au golit cache-ul de anunțuri, păstrând restul (planurile).

Observație: RabbitMQ 4 refuză o coadă temporară (non-durabilă) care nu e exclusivă (`transient_nonexcl_queues is
deprecated`). Coada fiecărei instanțe trebuie deci să fie exclusivă.

**De ce aici `autoAck: true`, iar la Exercițiul 2 `autoAck: false`? Ce garanție de livrare obținem?**

- La evenimentele de cache, mesajul e considerat livrat când pleacă de la broker. Garanția e *at-most-once*: dacă
  instanța cade chiar atunci, evenimentul se pierde. Nu e grav: cache-ul expiră oricum după 5 minute, iar o instanță
  care repornește are cache-ul gol. Golirea de două ori nu strică nimic, dar nici pierderea rară nu e periculoasă.
- La comenzi, `ack` se trimite manual, după ce emailul a plecat. Garanția e *at-least-once*: comanda nu se pierde, dar
  poate fi executată de două ori. O chitanță nu trebuie pierdută, deci aici siguranța contează mai mult.

## 5. Message Queue vs. Publish/Subscribe

| | Message Queue (comenzi) | Publish/Subscribe (evenimente) |
|---|---|---|
| Exemplu în Rentify | `TrimiteChitanta` → `comenzi.email` | `AnuntAprobat` → `evenimente.anunturi` (fanout) |
| Câți primesc un mesaj | unul singur (Worker-ele concurează) | toți abonații, fiecare în coada lui |
| Nume | imperativ („fă asta”) | trecut („s-a întâmplat asta”) |
| Cine știe de cine | expeditorul știe ce cere și pe ce coadă | cel care publică nu știe cine ascultă |
| Fără consumatori | mesajele așteaptă în coadă (au rămas `Ready` și după repornirea brokerului) | evenimentul se pierde (exchange-ul n-are unde să-l pună) |
| Confirmare | manuală (`ack` după procesare): at-least-once | automată (`autoAck`): at-most-once |
| Eșec | `nack` → DLQ (`comenzi.email.esuate`), mesajul nu se pierde | eroarea se scrie în log; nimic de reluat |
| Scalare | mai multe Worker-e = mai multe comenzi procesate în paralel | mai multe instanțe = fiecare primește tot |

## 6. Limite cunoscute

- Între salvarea plății și trimiterea comenzii există o fereastră mică: dacă serverul cade exact atunci, chitanța nu
  pleacă. Soluția completă este *Transactional Outbox*: comanda se salvează în aceeași tranzacție cu plata și e
  trimisă ulterior. Nu e implementată.
- Prin broker se anunță doar moderarea (aprobat / respins). Celelalte modificări de anunțuri golesc cache-ul doar pe
  instanța care le face; pe celelalte, cache-ul expiră după 5 minute.
