// 說明網站的英文版。不是逐句直譯：範例人名、說法依英語使用者的習慣改寫，按鈕名稱對照 App 的英文介面（src/i18n/en.js）。
// 截圖共用中文版的同一批圖（App 介面是繁體中文），所以有截圖的頁面開頭都放一行說明（NOTE）。
// 結構與 zh-Hant.mjs 完全相同：ui 介面字串、nav 目錄、pages 各頁內容。
const NOTE = '<p class="mute">The screenshots show the app in Traditional Chinese. The English interface has the same layout, and the buttons are named as in the text.</p>'

export default {
  ui: {
    siteName: 'CatKeeper (貓掌櫃)',
    orgName: 'CatKeeper',
    crumbSite: 'CatKeeper',
    guideName: 'Guide',
    published: '2026-12-03',
    skip: 'Skip to content',
    menuToggle: 'Open or close the menu',
    menuCheckbox: 'Open the menu',
    backHome: 'Back to the guide home',
    brandName: 'CatKeeper',
    brandSub: 'User guide',
    topTitle: 'CatKeeper Guide',
    navLabel: 'Guide contents',
    langLabel: 'Language',
    soon: 'Coming soon',
    cta: 'Get started',
    footer: { privacy: 'Privacy Policy', terms: 'Terms of Use', app: 'Open CatKeeper' },
    footBrand: 'CatKeeper',
  },
  nav: [
    ['home', 'Overview'],
    ['g', 'Walkthroughs'],
    ['travel', 'Splitting a group trip'],
    ['roommate', 'Splitting rent and bills'],
    ['currency', 'Travel in multiple currencies'],
    ['min', 'How settling up works'],
    ['g', 'Features'],
    ['group', 'Group expense splitting'],
    ['ledger', 'Personal ledger'],
    ['savings', 'Savings goals'],
    ['fx', 'Currency calculator'],
    ['g', 'More'],
    ['faq', 'FAQ'],
  ],
  pages: (c) => {
    const faq = c.faqPage({
      name: 'FAQ',
      h1: 'FAQ',
      groups: [
        { id: 'f-money', name: 'Cost and payments', items: [
          { q: 'Does it cost anything?', a: 'No. CatKeeper is a free tool for tracking and splitting expenses.' },
          { q: 'Will it collect money or make transfers for us?', a: 'No. CatKeeper only records expenses and does the math. It does not handle any payments, so people send the money to each other themselves. You can add your payment details so friends know where to send it.' },
        ] },
        { id: 'f-join', name: 'Joining and signing in', items: [
          { q: 'Can a friend join without creating an account?', a: 'Yes. They open your invite link, type a name, and join the group as a guest to log expenses with everyone else.' },
          { q: 'What information does signing in collect?', a: 'LINE sign-in gets only your display name and profile picture, never your phone number, email address or friend list. Google sign-in uses only an account identifier, your display name and your profile picture. It does not store your email address, phone number or contacts.' },
        ] },
        { id: 'f-data', name: 'Data and privacy', items: [
          { q: 'Who can see my expenses?', a: 'Only the members of the same group. Your financial data is not used for advertising and is not sold to third parties.' },
          { q: 'Can I delete my data?', a: 'Yes, at any time from inside the app. See the Privacy Policy for details.', html: 'Yes, at any time from inside the app. See the <a href="/privacy.html">Privacy Policy</a> for details.' },
        ] },
        { id: 'f-setup', name: 'Setup', items: [
          { q: 'Which currencies are supported?', a: '29 currencies. Expenses in a foreign currency are converted automatically at the current exchange rate.' },
        ] },
      ],
      next: `<p class="next">More questions? Start with the full example in <a href="${c.u('travel')}">Splitting a group trip</a>.</p>`,
    })
    return {
    home: {
      name: 'Guide',
      title: 'CatKeeper Guide: how to split trip expenses and group costs',
      desc: 'CatKeeper user guide: worked examples of splitting travel costs and group expenses, how settling up works, plus feature explanations and FAQ. It only records and calculates; it never handles payments.',
      body: `<header class="hero"><h1><span>Three friends, one trip,</span><span>who pays whom?</span></h1>
<div class="receipt" role="img" aria-label="Sample settlement receipt: Hao sends ¥3,000 and Mia sends ¥12,000 to An"><div>
<p>Okinawa, 5 days</p>
<ul><li><span>Flights · paid by An</span><span>¥36,000</span></li><li><span>Car rental · paid by Hao</span><span>¥18,000</span></li><li><span>Dinner · paid by Mia</span><span>¥9,000</span></li></ul>
<ul><li class="t"><span>Each person's share</span><span>¥21,000</span></li></ul>
<ul><li class="go"><span>Hao → An</span><span>¥3,000</span></li><li class="go"><span>Mia → An</span><span>¥12,000</span></li></ul>
</div></div></header>
<p class="lede">CatKeeper is a free tool with four parts: a personal ledger, group expense splitting, savings goals and a currency calculator. The articles here come in two kinds: walkthroughs that follow one real situation step by step, and feature pages for looking up how something works.</p>
<div class="entries">
  <a class="entry" href="${c.u('travel')}"><b>Walkthroughs</b>Start from a real situation and finish with the numbers: group trips, shared housing, multiple currencies, how settling up works.</a>
  <a class="entry" href="${c.u('group')}"><b>Features</b>Where things are and how to use them: group splitting, personal ledger, savings goals, currency calculator.</a>
</div>
<h2>All articles</h2>
<ul>
<li><a href="${c.u('travel')}">Splitting a group trip</a>: a full example with three friends in Okinawa</li>
<li><a href="${c.u('roommate')}">Splitting rent and bills</a>: rooms of different sizes, bills paid by different people</li>
<li><a href="${c.u('currency')}">Travel in multiple currencies</a>: how foreign amounts are converted and settled</li>
<li><a href="${c.u('min')}">How settling up works</a>: the steps, with an example</li>
<li><a href="${c.u('group')}">Group expense splitting</a>, <a href="${c.u('ledger')}">Personal ledger</a>, <a href="${c.u('savings')}">Savings goals</a>, <a href="${c.u('fx')}">Currency calculator</a></li>
<li><a href="${c.u('faq')}">FAQ</a></li>
</ul>
<aside class="note"><strong>One thing up front:</strong> CatKeeper only records expenses and does the math. It does not handle any payments. Once you know who owes whom, send the money yourselves through your bank or a payment app.</aside>
${c.cta}`,
    },

    travel: {
      name: 'Splitting a group trip',
      title: 'How to split trip expenses: a three-friend Okinawa example | CatKeeper',
      desc: 'How do you split travel costs? A worked example with three friends in Okinawa: create a group, log expenses, and settle up with a short list of transfers showing who advanced money and who pays whom.',
      body: `${c.bc('Splitting a group trip')}
<h1>How to split trip expenses: a full example with three friends in Okinawa</h1>
<p class="lede">An, Hao and Mia spend five days in Okinawa. Different people pay for the flights, the car and dinner. Back home, how do they square it all up? This article follows one example from creating the group to settling up.</p>
${NOTE}

<h2 id="result">The result first</h2>
<p>The three of them spent ¥63,000 in total, so each person's share is ¥21,000. An advanced the most, so Hao sends ¥3,000 and Mia sends ¥12,000 to An and everything is settled. Two transfers, with no need for everyone to pay everyone else.</p>

<h2 id="case">The example</h2>
<div class="tscroll"><table class="ledger">
<thead><tr><th>Item</th><th>Paid by</th><th class="n">Amount</th><th>Split</th></tr></thead>
<tbody>
<tr><td>Flights</td><td>An</td><td class="n">¥36,000</td><td>Equally among three</td></tr>
<tr><td>Car rental</td><td>Hao</td><td class="n">¥18,000</td><td>Equally among three</td></tr>
<tr><td>Dinner</td><td>Mia</td><td class="n">¥9,000</td><td>Equally among three</td></tr>
</tbody>
<tfoot><tr><td colspan="2">Total</td><td class="n">¥63,000</td><td>¥21,000 each</td></tr></tfoot>
</table></div>
<p>Take what each person has paid and subtract what they should have paid. That is their balance. A positive balance means others owe them; a negative balance means they owe others.</p>
<div class="tscroll"><table class="ledger">
<thead><tr><th>Person</th><th class="n">Paid</th><th class="n">Share</th><th class="n">Balance</th></tr></thead>
<tbody>
<tr><td>An</td><td class="n">¥36,000</td><td class="n">¥21,000</td><td class="n pos">+¥15,000</td></tr>
<tr><td>Hao</td><td class="n">¥18,000</td><td class="n">¥21,000</td><td class="n neg">−¥3,000</td></tr>
<tr><td>Mia</td><td class="n">¥9,000</td><td class="n">¥21,000</td><td class="n neg">−¥12,000</td></tr>
</tbody>
</table></div>

<h2 id="steps">Step by step</h2>
<ol class="steps">
<li><strong>Create the group and pick the right currency</strong>Create a new group, enter a group name, and choose Japanese yen as the settlement currency. Every expense is converted into this currency for settling up.
${c.shot('travel-create.webp', 'Create group screen: group name Okinawa 5 days, settlement currency Japanese yen', 'Create group: name and settlement currency', true)}</li>
<li><strong>Add your friends</strong>Friends can join with an invite link, signing in with LINE or Google, or just typing a name to join as a guest. You can also add guest names for your friends yourself on the members screen, without waiting for them to sign in.
${c.shot('travel-members.webp', 'Members screen: creator An, guests Hao and Mia, and a field to add a guest name below', 'Members: adding guest names', true)}</li>
<li><strong>Log each payment as it happens</strong>Tap the "Add" button in the middle of the bottom bar and enter the item name and amount. Under "Who paid" choose the person who paid, and for "Split method" choose "Equal". The screen lists how much each person owes. The ¥36,000 flights were paid by An and split three ways, so ¥12,000 each. If only some people took part, use "Selected people", "By shares", "By percentage" or "Custom amounts" instead.
${c.shot('travel-expense.webp', 'Add expense screen: category transport, item Flights, amount 36,000 yen, paid by An, split equally, 12,000 yen each for three people', 'Add expense: amount, who paid, split method', true)}
After all three are logged, the expenses page lists each one by date and shows the ¥63,000 total.
${c.shot('travel-list.webp', 'Group expenses page: total 63,000 yen, with three expenses listed (car rental, dinner, flights) and who paid for each', 'Expenses page: total and itemised list', true)}</li>
<li><strong>When the trip ends, open the settle screen</strong>Tap "Settle up" in the bottom bar. "Suggested transfers" lists each payment: Mia sends An ¥12,000 and Hao sends An ¥3,000, matching the numbers above. To see where an amount comes from, open "Spending by person". Each suggestion has a "Transfer →" button. After you have sent the money, record the transfer in the app so the balances update.
${c.shot('travel-settle.webp', 'Settle screen: total 63,000 yen, suggested transfers are Mia to An 12,000 yen and Hao to An 3,000 yen', 'Settle screen: who pays whom', true)}</li>
</ol>

<h2 id="read">Reading the settle screen</h2>
<p>Each card is one suggested transfer: who pays whom and how much. The suggestions match everyone's balances using a small number of transfers, never more than one fewer than the number of people involved. Amounts are rounded to the settlement currency's decimals, so yen are whole numbers and US dollars go to the cent. You can add your payment details first so friends know where to send the money. To send in a different currency, change "Transfer currency" at the top of the settle screen.</p>

<p class="next">Next: <a href="${c.u('group')}">The split methods in group expense splitting</a></p>
${c.cta}`,
    },

    group: {
      name: 'Group expense splitting',
      title: 'Group expense splitting: five ways to split | CatKeeper',
      desc: 'CatKeeper group splitting: five split methods (equal, selected people, shares, percentage, custom amounts), multiple payers, receipt photos, budgets and CSV export.',
      body: `${c.bc('Group expense splitting')}
<h1>Group expense splitting</h1>
<p class="lede">A group is one shared set of books: a trip, a dinner out, or a shared apartment. Everyone logs costs in the same place and the app works out what each person owes.</p>
${NOTE}

<h2 id="create">Creating a group and inviting people</h2>
<p>A group can have its own icon, color and cover image. Invite friends with an invite link. A friend who would rather not sign in can type a name and join as a guest to log expenses along with everyone else.</p>
${c.shot('travel-list.webp', 'Group expenses page: group name, members and total at the top, then each expense listed by date with who paid and the amount', 'Group expenses page: members, total and itemised list (sample data)', true)}

<h2 id="split">Five ways to split</h2>
<p>For each expense you pick one method to decide who owes what.</p>
<div class="tscroll"><table class="ledger">
<thead><tr><th>Method</th><th>When to use it</th><th>Example</th></tr></thead>
<tbody>
<tr><td>Equal</td><td>Everyone has a share</td><td>Three people eat a ¥900 meal: ¥300 each</td></tr>
<tr><td>Selected people</td><td>Only some people took part</td><td>Two people order drinks for ¥600: ¥300 each for those two</td></tr>
<tr><td>By shares</td><td>People used different amounts</td><td>¥25,000 lodging: two double rooms at 2 shares each and a single at 1 share, ¥5,000 a share</td></tr>
<tr><td>By percentage</td><td>A fixed ratio</td><td>¥30,000 rent split 70% and 30%: ¥21,000 and ¥9,000</td></tr>
<tr><td>Custom amounts</td><td>Everyone owes a different amount</td><td>Each person types their own amount</td></tr>
</tbody>
</table></div>

<p>With "By shares", a shares field appears for each person, and the screen shows each person's amount as you type. The screenshot below splits a shared apartment's rent this way: 4 shares for the master bedroom, 3 for the second bedroom and 3 for the small room.</p>
${c.shot('roommate-shares.webp', 'Add expense screen: split by shares, master bedroom 4 shares, second bedroom 3 shares, small room 3 shares, owing 12,000, 9,000 and 9,000 Taiwan dollars', 'Split by shares: enter each person\'s shares (sample data)', true)}

<h2 id="pay">Multiple payers and receipts</h2>
<p>One expense can be paid by several people, each putting in their own amount. Every expense can also carry a category, a note, a date and a receipt photo, which makes it easier to find things later.</p>

<h2 id="budget">Budget and stats</h2>
<p>You can set an overall budget for the group; the app shows your progress and warns you as it is used up. The stats page summarizes spending by category and by person, and you can export everything to CSV to work with elsewhere.</p>

<p class="next">For the full flow: <a href="${c.u('travel')}">Splitting a group trip</a></p>
${c.cta}`,
    },

    roommate: {
      name: 'Splitting rent and bills',
      title: 'How to split rent and utilities with roommates | CatKeeper',
      desc: 'How do roommates split rent and utilities? A three-person example: rooms of different sizes share the rent by shares, utilities and internet are split equally, and the month-end settle-up shows who pays whom.',
      body: `${c.bc('Splitting rent and bills')}
<h1>How to split rent and utilities with roommates when the rooms differ</h1>
<p class="lede">Three people share an apartment. The master bedroom, second bedroom and small room are different sizes, so the rent can't be split evenly, while utilities and internet are. The bills are paid by different people, so how do you square it all up at month end?</p>
${NOTE}

<h2 id="result">The result first</h2>
<p>This month's three bills total NT$ 33,000. Ming paid the rent to the landlord, so at month end Hua sends Ming NT$ 7,600 and Mei sends Ming NT$ 9,400, and all three have paid what they owe.</p>

<h2 id="case">The example</h2>
<div class="tscroll"><table class="ledger">
<thead><tr><th>Bill</th><th>Paid by</th><th class="n">Amount</th><th>How it's split</th></tr></thead>
<tbody>
<tr><td>Rent</td><td>Ming</td><td class="n">NT$ 30,000</td><td>By shares: master 4, second 3, small 3</td></tr>
<tr><td>Utilities</td><td>Hua</td><td class="n">NT$ 2,400</td><td>Equally among three</td></tr>
<tr><td>Internet</td><td>Mei</td><td class="n">NT$ 600</td><td>Equally among three</td></tr>
</tbody>
<tfoot><tr><td colspan="2">Total</td><td class="n">NT$ 33,000</td><td></td></tr></tfoot>
</table></div>
<p>The rent splits into 10 shares of NT$ 3,000, so the master bedroom pays NT$ 12,000 and the second bedroom and small room NT$ 9,000 each. Utilities and internet together come to NT$ 1,000 per person. Ming has the master bedroom, Hua the second bedroom and Mei the small room, so the balances come out like this.</p>
<div class="tscroll"><table class="ledger">
<thead><tr><th>Person</th><th class="n">Paid</th><th class="n">Share</th><th class="n">Balance</th></tr></thead>
<tbody>
<tr><td>Ming (master)</td><td class="n">NT$ 30,000</td><td class="n">NT$ 13,000</td><td class="n pos">+NT$ 17,000</td></tr>
<tr><td>Hua (second)</td><td class="n">NT$ 2,400</td><td class="n">NT$ 10,000</td><td class="n neg">−NT$ 7,600</td></tr>
<tr><td>Mei (small)</td><td class="n">NT$ 600</td><td class="n">NT$ 10,000</td><td class="n neg">−NT$ 9,400</td></tr>
</tbody>
</table></div>

<h2 id="steps">Step by step</h2>
<ol class="steps">
<li><strong>Create the group and choose Taiwan dollars</strong>Create a new group, name it something like "Our apartment", and keep the default settlement currency, New Taiwan dollar (TWD).
${c.shot('roommate-create.webp', 'Create group screen: group name Our apartment, settlement currency New Taiwan dollar', 'Create group: name and settlement currency', true)}</li>
<li><strong>Invite your roommates</strong>Send the invite link to your roommates' group chat. They can sign in with LINE or Google, or just type a name and join as a guest. You can also add guest names for them yourself on the members screen.</li>
<li><strong>Log each bill as one expense</strong>Start with the rent: item "Rent", amount 30,000, "Who paid" Ming, "Split method" "By shares", then enter 4 for the master bedroom, 3 for the second bedroom and 3 for the small room. The screen immediately shows each person's amount: NT$ 12,000, 9,000 and 9,000. For utilities and internet just choose "Equal". You could also use "By percentage" with 40%, 30% and 30% for the same result. You can attach a photo of the bill to the expense.
${c.shot('roommate-shares.webp', 'Add expense screen: item rent, amount 30,000 Taiwan dollars, paid by Ming, split by shares, master 4, second 3, small 3, owing 12,000, 9,000 and 9,000 Taiwan dollars', 'Rent split by shares: 4, 3 and 3, 10 shares in all', true)}</li>
<li><strong>Open the settle screen at month end</strong>Tap "Settle up" in the bottom bar. "Suggested transfers" shows Mei sending Ming NT$ 9,400 and Hua sending Ming NT$ 7,600, matching the numbers above. After sending the money with "Transfer →", record the transfer in the app so the balances update.
${c.shot('roommate-settle.webp', 'Settle screen: total 33,000 Taiwan dollars, suggested transfers are Mei to Ming 9,400 and Hua to Ming 7,600', 'Settle screen: two transfers from three bills', true)}</li>
</ol>

<h2 id="monthly">Settle monthly, or let it build up</h2>
<p>You don't have to settle every month. You can keep adding to the same group for several months and settle when you're ready.</p>
<p class="next">Related: <a href="${c.u('group')}">The split methods in group expense splitting</a></p>
${c.cta}`,
    },

    currency: {
      name: 'Travel in multiple currencies',
      title: 'Tracking travel spending in multiple currencies | CatKeeper',
      desc: 'How do you track a trip when you pay in yen or euros? How CatKeeper handles the settlement currency, automatic conversion of foreign amounts, the home currency reference, and which currency to transfer in.',
      body: `${c.bc('Travel in multiple currencies')}
<h1>Travel in multiple currencies: yen, euros and more in one set of books</h1>
<p class="lede">You pay in a foreign currency while travelling, then have to settle with friends back home. CatKeeper lets you log each expense in the local currency and converts it to the group's settlement currency for you.</p>
${NOTE}

<h2 id="base">Settlement currency and expense currency</h2>
<p>Every group has one settlement currency, such as Taiwan dollars, and all amounts are settled in it. When you log an expense you can switch it to any of the other 28 currencies (29 are supported in all). The app converts it at the exchange rate, and the original amount, the rate and the converted amount are all saved on that expense, so later rate changes never alter old entries.</p>
<div class="tscroll"><table class="ledger">
<thead><tr><th>Item</th><th>Paid by</th><th class="n">Original amount</th><th class="n">Sample rate</th><th class="n">In settlement currency</th></tr></thead>
<tbody>
<tr><td>Drugstore</td><td>Xiang</td><td class="n">¥23,800</td><td class="n">0.215</td><td class="n">NT$ 5,117</td></tr>
<tr><td>Nishiki Market</td><td>Yu</td><td class="n">¥11,200</td><td class="n">0.215</td><td class="n">NT$ 2,408</td></tr>
</tbody>
</table></div>
${c.shot('kyoto-list.webp', 'Group expenses page: two yen expenses with the converted Taiwan dollar amounts 5,117 and 2,408 shown under each amount, total 7,525 Taiwan dollars', 'The converted amount is shown under each yen expense (sample data)', true)}

<h2 id="rate">Where the exchange rate comes from</h2>
<p>The rate is a live reference rate, <strong>not the rate your bank or card actually applies</strong>. What your card really charged is whatever is on your statement. If the rate looks too far off, you can edit it by hand.</p>

<h2 id="home">Home currency: for reference only</h2>
<p>A group can also have a "Home currency (reference)". Once it's set, each expense's detail page shows an approximate amount under the figure, such as "≈ NT$ 149", so you can compare with the currency you normally think in. This is for reference only and <strong>does not affect settlement or balances</strong>. The list page does not show it.</p>

<h2 id="settle">Which currency to transfer in</h2>
<p>At the top of the settle screen is "Transfer currency", which defaults to the settlement currency. If you change it, every suggested transfer on the page is converted into that currency at the live rate, and the card borders turn amber to remind you it isn't the settlement currency.</p>

<p class="next">Related: <a href="${c.u('fx')}">Currency calculator</a>　<a href="${c.u('travel')}">Splitting a group trip</a></p>
${c.cta}`,
    },

    min: {
      name: 'How settling up works',
      title: 'How group settling up works: clearing debts with few transfers | CatKeeper',
      desc: 'How does a group clear its debts with few transfers? A four-person example showing how balances are worked out, matched into transfers, and how amounts are rounded.',
      body: `${c.bc('How settling up works')}
<h1>How settling up works: clearing debts with a few transfers</h1>
<p class="lede">When four people have been covering for each other, paying back each expense separately could take a lot of transfers. CatKeeper first adds everything up into one balance per person, then matches them into transfers.</p>
${NOTE}

<h2 id="why">Why start with balances</h2>
<p>On a trip, A paid for the flights, B paid for dinner and C bought the tickets. If you settle "who owes whom" one expense at a time, you end up going in circles. Each person really only cares about two numbers: how much they paid in total and how much they should have paid. Subtract one from the other and you have their balance. A positive balance means others owe them, and a negative balance means they owe others.</p>

<h2 id="steps">The steps</h2>
<ol class="steps">
<li><strong>Work out each person's balance</strong>Balance = paid − share. All the balances add up to 0.</li>
<li><strong>Split into two groups</strong>People with a positive balance receive money; people with a negative balance pay.</li>
<li><strong>Find groups that cancel out</strong>If some people's balances add up to exactly 0, they can settle among themselves as their own group without involving anyone else. For a small number of people, CatKeeper finds the way to split them into the most groups.</li>
<li><strong>Match them up</strong>Within each group, the person who owes the most pays the person who is owed the most, for the smaller of their two amounts.</li>
<li><strong>Repeat</strong>Anyone whose balance reaches zero drops off the list, and the rest keep matching until everyone is at 0.</li>
</ol>

<h2 id="case">Example: four people</h2>
<div class="tscroll"><table class="ledger">
<thead><tr><th>Person</th><th class="n">Balance</th></tr></thead>
<tbody>
<tr><td>A</td><td class="n pos">+¥9,000</td></tr>
<tr><td>B</td><td class="n pos">+¥3,000</td></tr>
<tr><td>C</td><td class="n neg">−¥5,000</td></tr>
<tr><td>D</td><td class="n neg">−¥7,000</td></tr>
</tbody>
</table></div>
<p>D owes the most and A is owed the most, so D sends A ¥7,000 first. A is still owed ¥2,000, which C pays; C's remaining ¥3,000 goes to B. Three transfers, and all four people are back to zero.</p>
<div class="tscroll"><table class="ledger">
<thead><tr><th>Pays</th><th>Receives</th><th class="n">Amount</th></tr></thead>
<tbody>
<tr><td>D</td><td>A</td><td class="n">¥7,000</td></tr>
<tr><td>C</td><td>A</td><td class="n">¥2,000</td></tr>
<tr><td>C</td><td>B</td><td class="n">¥3,000</td></tr>
</tbody>
</table></div>
<p>The number of transfers is never more than the number of people involved minus one, so at most 3 for four people.</p>
<p>In the app, the same books show the same three suggestions on the settle screen.</p>
${c.shot('min-settle.webp', 'Settle screen: total 21,000 yen, suggested transfers are D to A 7,000 yen, C to A 2,000 yen and C to B 3,000 yen', 'Settle screen: three suggested transfers for four people (sample)', true)}

<h2 id="groups">Example: six people, two groups</h2>
<div class="tscroll"><table class="ledger">
<thead><tr><th>Person</th><th class="n">Balance</th></tr></thead>
<tbody>
<tr><td>A</td><td class="n pos">+¥7,000</td></tr>
<tr><td>B</td><td class="n pos">+¥4,000</td></tr>
<tr><td>C</td><td class="n pos">+¥3,000</td></tr>
<tr><td>D</td><td class="n pos">+¥1,000</td></tr>
<tr><td>E</td><td class="n neg">−¥8,000</td></tr>
<tr><td>F</td><td class="n neg">−¥7,000</td></tr>
</tbody>
</table></div>
<p>A's +¥7,000 and F's −¥7,000 cancel exactly, so F sends A ¥7,000 and they are done. The other four, B, C, D and E, also add up to 0: E sends ¥4,000, ¥3,000 and ¥1,000 to B, C and D. That is 4 transfers in total. If you skipped the grouping and just matched from the largest amounts down, the same books would need one more transfer (5).</p>
<p>Finding the groups means trying many ways to split, which takes longer as the number of people grows. When more than 16 people are involved, CatKeeper falls back to the simple matching above: the number of transfers is still never more than the number of people involved minus one, but it may not be the absolute minimum.</p>

<h2 id="round">How amounts are rounded</h2>
<p>Amounts are rounded to the settlement currency's decimal places: whole numbers for yen and Taiwan dollars, to the cent for US dollars. If rounding leaves a leftover fraction that comes to 0, it isn't listed as a transfer. Once everyone has made the suggested transfers, no new suggestions appear.</p>

<p class="next">Related: <a href="${c.u('travel')}">Splitting a group trip</a></p>
${c.cta}`,
    },

    ledger: {
      name: 'Personal ledger',
      title: 'Personal ledger: books, accounts, budgets and recurring entries | CatKeeper',
      desc: 'CatKeeper personal ledger: multiple ledgers and accounts, foreign currency entries, calendar and charts, budgets, recurring entries, syncing your share of group expenses, plus CSV export and backup.',
      body: `${c.bc('Personal ledger')}
<h1>Personal ledger</h1>
<p class="lede">A set of books only you can see: several ledgers, several accounts, and foreign currencies too. Open it with "Ledger" in the bottom navigation.</p>
${NOTE}
${c.shot('ledger.webp', 'Personal ledger home: days with entries have a small dot on the calendar, weekends and holidays are in red, and the entries for the selected day are listed below', 'Ledger home: calendar and the day\'s entries (sample data)')}

<h2 id="book">Ledgers and accounts</h2>
<p>One account can have several ledgers, each with its own reporting currency. Inside a ledger you can create several accounts such as cash, bank, credit card and foreign-currency cash. Each account has one currency and an opening balance; for a credit card you owe on, enter the opening balance as a negative number. The accounts page shows your net worth, with foreign-currency accounts converted at the current rate. An account can be archived, which stops new entries but keeps its entries and balance.</p>
${c.shot('accounts.webp', 'Accounts page: net worth at the top, with the balances of cash, bank, credit card and yen cash listed below', 'Accounts page: net worth and each balance (sample data)')}

<h2 id="entry">Adding an entry</h2>
<p>Tap "Add" in the middle of the bottom bar to open the entry panel from the bottom. At the top you switch between expense, income and transfer (moving money between accounts, which isn't counted as income or spending). In the middle you fill in the date, category, account and note, and below is a number pad. The amount field accepts sums: press 180, plus, 95 and the screen shows "= 275"; press "=" for the result and then save. Use "Add another" to keep entering. For a foreign-currency payment, tap the currency beside the amount and pick the local currency, and the app converts it to the reporting currency. If the account uses a different currency you can also edit the amount that was actually charged. You can assign the entry to a trip as well.</p>
${c.shot('ledger-entry.webp', 'Entry panel: expense, date, category dining, account cash, note lunch and drink, the amount field showing the sum 180 plus 95 equals 275, number pad below', 'Entry panel: the amount field takes sums (sample data)', true)}

<h2 id="stats">Calendar and charts</h2>
<p>The home page is a calendar. Days with entries are marked, and holidays are in red. The charts page shows spending by category and a 6-month trend, and can switch to a yearly view. The month start day, week start day and year start month can all be changed under the "Advanced" tab in Settings, so you can, for example, treat the 5th as the start of each month.</p>
${c.shot('stats.webp', 'Charts page: this month\'s spending, income and balance, with a donut chart of categories and their amounts below', 'Charts page: share by category (sample data)')}

<h2 id="budget">Budgets</h2>
<p>On the "Budget" page in Settings you can set a monthly budget, a yearly budget, and a monthly budget for each spending category such as dining, transport and lodging. Amounts are in the reporting currency and are saved automatically when you leave the field; clear the field to remove a budget. Budgets count spending only, with no deduction for income. At 80% used it shows as close, and past 100% it shows how much you are over.</p>
${c.shot('ledger-budget.webp', 'Budget settings page: monthly budget 20,000, yearly budget 240,000, and category monthly budgets of 6,000 for dining, 2,000 for transport and 3,000 for shopping', 'Budget settings (sample data)', true)}

<h2 id="recurring">Recurring entries</h2>
<p>For fixed items such as rent and subscriptions, add them on the "Recurring entries & transfers" page in Settings: enter a name, account, amount and category, choose how often it repeats (daily, weekly, monthly or yearly) and which day of the month, then a start date; the end date is optional. If the start date is in the past, you're told "N entries will be added" before you save. Recurring items are filled in automatically up to today whenever you open the ledger, and never twice.</p>
${c.shot('ledger-recurring.webp', 'New recurring entry screen: expense, name internet bill, amount 599, category daily needs, repeats monthly on the 3rd, start date, with a note below that one entry will be added on saving', 'New recurring entry (sample data)', true)}

<h2 id="group">Linking a group</h2>
<p>On the "Split groups" tab in Settings you can link a split group to a ledger. Once linked, your share of each group expense is synced into your personal entries and counted in the stats. These synced entries don't affect account balances; to have them count toward a balance, use "Import to account" to turn them into ordinary entries. Expenses other members add later come in when you tap "Refresh".</p>

<h2 id="data">Data: export and backup</h2>
<p>The "Data" tab in Settings can export the whole ledger as CSV and download a backup file. Restoring a backup always creates a new ledger and never touches your existing ones.</p>
<p class="next">Related: <a href="${c.u('fx')}">Trip records in the currency calculator</a>　<a href="${c.u('group')}">Group expense splitting</a></p>
${c.cta}`,
    },

    savings: {
      name: 'Savings goals',
      title: 'Savings goals: track deposits and progress | CatKeeper',
      desc: 'CatKeeper savings goals: create several goals, record deposits and withdrawals, and follow progress with a progress bar and days remaining.',
      body: `${c.bc('Savings goals')}
<h1>Savings goals</h1>
<p class="lede">Saving up for a trip, a camera, or a year-end cushion? Give each goal an amount and a date, record every deposit and withdrawal, and watch the progress bar fill.</p>
${NOTE}
${c.shot('savings-goal.webp', 'Savings goal page: NT$ 47,000 saved, progress bar at 58%, target NT$ 80,000, 69 days left, with three deposits listed below', 'Goal page: amount saved, progress and deposits (sample data)', true)}

<h2 id="create">Creating a goal</h2>
<p>Under "Goals" on the home page, tap "New goal" and enter a title (up to 50 characters), a target amount and a currency. The target date is optional; if you don't want one, tap "Clear date".</p>
${c.shot('savings-new.webp', 'New savings goal window: title Hokkaido in winter, target amount 80,000, currency New Taiwan dollar, target date 10 February 2027', 'New savings goal (sample data)', true)}

<h2 id="record">Recording deposits and withdrawals</h2>
<p>Open a goal, tap "Add entry", choose "Deposit" or "Withdraw", and enter the amount, a title (optional) and the date. The amount saved is all deposits minus all withdrawals, so editing or deleting an entry updates it too. The history is collapsed by default; expand it to see entries from newest to oldest, and tap one to edit or delete it.</p>
${c.shot('savings-entry.webp', 'Add entry window: type deposit, amount 12,000, title November deposit, date 15 November 2026', 'Recording a deposit (sample data)', true)}

<h2 id="progress">How progress is shown</h2>
<ul>
<li>The progress bar shows the percentage saved of the target, and a goal that reaches it is marked "Achieved".</li>
<li>If you set a target date, the days remaining are shown, with markers for due today and overdue.</li>
<li>Saving more than the target is fine; the bar simply stops at 100%.</li>
<li>Goals are visible only to you. Deleting a goal also deletes its deposits and withdrawals.</li>
</ul>

${c.cta}`,
    },

    fx: {
      name: 'Currency calculator',
      title: 'Currency calculator: multi-currency conversion and trip records | CatKeeper',
      desc: 'CatKeeper currency calculator: convert several currencies at once, card fee and tax-free shortcuts, custom rates, and record what you actually paid straight into a trip.',
      body: `${c.bc('Currency calculator')}
<h1>Currency calculator</h1>
<p class="lede">Shopping abroad? Enter an amount in one currency and the others convert at the same time. You can also add a card fee or take off tax, then record what you actually paid straight into a trip.</p>
${NOTE}
${c.shot('fx.webp', 'Currency calculator: 3,800 Taiwan dollars converted at once to 18,491 yen and 118.4 US dollars, with card and tax-free shortcuts and the calculator keypad below', 'The calculator: several rows convert together, with shortcuts and keypad below (sample data)')}

<h2 id="rows">Several rows at once</h2>
<p>The screen has 2 to 6 currency rows, by default Taiwan dollars, yen and US dollars. Enter an amount in any row and the others convert instantly. Add, remove and drag to reorder currencies on the "Currencies" tab. Rates are reference rates, not the rate your bank or card actually uses; you can also set a custom rate for any currency, and a custom rate takes priority.</p>

<h2 id="pay">What you pay, and shortcuts</h2>
<p>A row of shortcuts sits above the keypad. By default you see "Card +1.5%" and "Tax-free −10%": the card shortcut adds a card fee to the amount, and tax-free takes the tax out of a tax-inclusive price (for example 10% in Japan). The selected row is the currency you actually pay in, and shortcuts apply directly to it. The "Shortcuts" tab in settings also offers Service (+10%), Sales tax (+8%) and Tip (+15%). Each shortcut has a switch that decides whether it appears on the keypad, the percentages can be edited, and you can add your own surcharges or deductions, such as a discount.
${c.shot('fx-shortcuts.webp', 'Calculator settings, Shortcuts tab: card fee 1.5% and tax-free 10% switched on, service charge 10%, sales tax 8% and tip 15% switched off, and a place to add custom shortcuts below', 'Calculator settings: the Shortcuts tab (sample data)', true)}</p>

<h2 id="trip">Trips and recording</h2>
<p>You can first create a "trip", such as a five-day Kyoto holiday: enter a trip name, the travel currency and your home currency. The budget is optional, and you decide whether the trip's entries show in the ledger and whether they count in your personal stats.
${c.shot('fx-trip.webp', 'New trip window: trip name Kyoto 5 days, travel currency yen, home currency New Taiwan dollar, budget 120,000, and the options for how it shows in the ledger', 'New trip (sample data)', true)}</p>
<p>With a trip selected, press the receipt key on the keypad and the amount you paid, its currency and the current rate are carried into the entry panel; saving it creates a trip entry in your personal ledger. With no trip selected, the receipt key is greyed out. A trip can be set to count in your personal stats or not.</p>
<p>A deleted trip goes to the trash first and can be restored at any time. After 30 days it is deleted permanently, the next time you open the currency page.</p>

<p class="next">Related: <a href="${c.u('ledger')}">Personal ledger</a>　<a href="${c.u('currency')}">Travel in multiple currencies</a></p>
${c.cta}`,
    },

    faq: {
      name: 'FAQ',
      title: 'FAQ | CatKeeper',
      desc: 'CatKeeper FAQ: is it free, does it handle payments, can friends join without signing up, and what information does signing in collect.',
      body: faq.body,
      ld: faq.ld,
    },
    }
  },
}
