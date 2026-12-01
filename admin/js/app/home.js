/* Home: the league's own public page is the home page. Admins land on it and get the admin tools there. */
/* These files share one global scope; they load in the order listed in admin/index.html. */
"use strict";

function renderHome() { location.assign("../league/?l=" + encodeURIComponent(state.league.id)); }
