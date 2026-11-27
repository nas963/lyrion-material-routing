/**
 * Material Routing: adresa u adres baru prati stranicu otvorenu u dijalogu podesavanja
 * (Server settings, stranice pluginova), pa refresh vraca istu stranicu, a back ide na
 * prethodnu stranicu u dijalogu umesto da zatvori ceo dijalog.
 *
 * Ucitava ga custom.js koji postavlja plugin MaterialRouting. Oslanja se na interne delove
 * Material Skin-a (bus, openServerSettings, #embeddedIframe); ako ih nema, ne radi nista.
 */
(function () {
    'use strict';
    if (window.mskRouting) {
        return;
    }
    window.mskRouting = { version: 1, stack: function () { return stack.slice(); } }; // stack: za proveru u konzoli

    var SERVER_BASIC = '/material/settings/server/basic.html';
    var stack = [];          // stranice (putanja+upit) posecene u otvorenom dijalogu
    var kind = undefined;    // 'server' | 'other'
    var title = undefined;
    var pending = undefined; // stranica koju treba otvoriti posle prvog ucitavanja (refresh)
    var hooked = typeof WeakSet == 'function' ? new WeakSet() : undefined;

    function relUrl(href) {
        try {
            var u = new URL(href, window.location.href);
            if (u.origin !== window.location.origin || u.pathname == 'blank') {
                return undefined;
            }
            return u.pathname + u.search.replace(/[?&]+$/, ''); // bez '?'/'&' koje dodaje syncVm
        } catch (e) {
            return undefined;
        }
    }

    function parseHash() {
        var h = window.location.hash;
        if (!h || h.length < 2) {
            return undefined;
        }
        var res = {};
        h.substring(1).split('&').forEach(function (kv) {
            var i = kv.indexOf('=');
            if (i > 0) {
                try {
                    res[kv.substring(0, i)] = decodeURIComponent(kv.substring(i + 1));
                } catch (e) { }
            }
        });
        if (res.settings && res.settings.charAt(0) == '/') {
            return { kind: 'server', page: res.settings };
        }
        if (res.page && res.page.charAt(0) == '/') {
            return { kind: 'other', page: res.page, title: res.title };
        }
        return undefined;
    }

    // Citljiv zapis: '/', ':' i ',' ostaju kakvi jesu.
    function enc(text) {
        return encodeURIComponent(text).replace(/%2F/gi, '/').replace(/%3A/gi, ':').replace(/%2C/gi, ',');
    }

    // Stranice server settings dobijaju ?player=...&playerid=... od Material-a; za adresu nisu potrebni.
    function serverPage(page) {
        var q = page.indexOf('?');
        if (q < 0) {
            return page;
        }
        var params = page.substring(q + 1).split('&').filter(function (kv) {
            var k = kv.split('=')[0];
            return kv.length > 0 && 'player' != k && 'playerid' != k;
        });
        return page.substring(0, q) + (params.length > 0 ? '?' + params.join('&') : '');
    }

    function setHash(page) {
        var base = window.location.pathname + window.location.search;
        var url = base;
        if (undefined != page) {
            url += 'server' == kind
                ? '#settings=' + enc(serverPage(page))
                : '#page=' + enc(page) + (title ? '&title=' + enc(title) : '');
        }
        if (url != base + window.location.hash) {
            try {
                window.history.replaceState(window.history.state, '', url);
            } catch (e) { }
        }
    }

    function frame() {
        return document.getElementById('embeddedIframe');
    }

    function framePage() {
        var f = frame();
        try {
            return f && f.contentWindow ? relUrl(f.contentWindow.location.href) : undefined;
        } catch (e) {
            return undefined; // druga adresa (cross-origin)
        }
    }

    function dialogVm() {
        var el = frame();
        while (el) {
            var vm = el.__vue__;
            while (vm) {
                if (typeof vm.goBack == 'function' && Array.isArray(vm.history)) {
                    return vm;
                }
                vm = vm.$parent;
            }
            el = el.parentElement;
        }
        return undefined;
    }

    function dialogOpen() {
        var st = window.bus && bus.$store ? bus.$store.state : undefined;
        return undefined != st && 'iframe' == st.activeDialog && (!st.visibleMenus || 0 == st.visibleMenus.size);
    }

    function onLoad() {
        var page = framePage();
        if (undefined == page) {
            return;
        }
        if (undefined != pending) {
            var target = pending;
            pending = undefined;
            if (target != page) {
                stack.push(page);
                frame().contentWindow.location.replace(target);
                return;
            }
        }
        if (stack.length > 1 && stack[stack.length - 2] == page) {
            stack.pop(); // browser je sam vratio iframe (back)
        } else if (stack[stack.length - 1] != page) {
            stack.push(page);
        }
        setHash(page);
        syncVm();
    }

    // Prethodna stranica u dijalogu; false ako je nema (tada radi Material-ovo ponasanje).
    function goPrev() {
        if (stack.length < 2) {
            return false;
        }
        stack.pop();
        var target = stack[stack.length - 1];
        setHash(target);
        // browser je mozda vec vratio iframe (njegov unos u istoriji), pa se proverava posle trenutka
        setTimeout(function () {
            var f = frame();
            if (f && f.contentWindow && framePage() != target) {
                f.contentWindow.location.replace(target);
            }
        }, 50);
        return true;
    }

    function hookDialog() {
        var f = frame();
        if (!f) {
            setTimeout(hookDialog, 50);
            return;
        }
        if (!hooked || !hooked.has(f)) {
            f.addEventListener('load', onLoad);
            if (hooked) {
                hooked.add(f);
            }
        }
    }

    // Strelica nazad u traci dijaloga koristi Material-ovu listu 'history' (prazna = zatvori dijalog),
    // a stranice koje iframe otvori sam (npr. izbor iz padajuce liste) u nju ne ulaze. Zato se lista
    // puni nasim stekom. Stavka jednaka trenutnom 'src' ne bi promenila iframe, pa dobija '?'/'&' na kraj.
    function syncVm() {
        var vm = dialogVm();
        if (!vm || !Array.isArray(vm.history)) {
            return;
        }
        var src = vm.src;
        vm.history = stack.slice(0, -1).map(function (p) {
            return p == src ? p + (p.indexOf('?') < 0 ? '?' : '&') : p;
        });
    }

    function restore(saved) {
        if ('server' == saved.kind) {
            if (typeof openServerSettings != 'function' || !bus.$store.state.unlockAll) {
                return;
            }
            lmsCommand('', ['material-skin', 'server']).then(function (resp) {
                var name = resp && resp.data && resp.data.result ? resp.data.result.libraryname : undefined;
                if (saved.page.split('?')[0] != SERVER_BASIC) {
                    pending = saved.page;
                }
                openServerSettings(name, 0);
            }).catch(function () { });
        } else {
            bus.$emit('dlg.open', 'iframe', saved.page, saved.title || '');
        }
    }

    function init() {
        if (!window.bus || !bus.$store || typeof DEFERRED_LOADED == 'undefined' || typeof lmsCommand != 'function') {
            setTimeout(init, 100);
            return;
        }
        bus.$on('iframe.open', function (page, dlgTitle) {
            var serverTitle = typeof TB_SERVER_SETTINGS != 'undefined' && TB_SERVER_SETTINGS.title ? TB_SERVER_SETTINGS.title : undefined;
            kind = (serverTitle && dlgTitle && 0 == dlgTitle.indexOf(serverTitle)) || String(page).indexOf('server/basic.html') >= 0 ? 'server' : 'other';
            title = dlgTitle;
            stack = [];
            bus.$nextTick(hookDialog);
        });
        bus.$on('iframeClosed', function () {
            stack = [];
            pending = undefined;
            setHash(undefined);
        });
        // browser back: unutar dijaloga ide na prethodnu stranicu; capture na window-u stize pre Material-a
        window.addEventListener('popstate', function (ev) {
            if (dialogOpen() && goPrev()) {
                ev.stopImmediatePropagation();
            }
        }, true);

        var saved = parseHash();
        if (saved) {
            setTimeout(function () { restore(saved); }, 300);
        }
    }

    init();
})();
