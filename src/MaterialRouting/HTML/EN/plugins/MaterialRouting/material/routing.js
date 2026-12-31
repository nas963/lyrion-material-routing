/**
 * Material Routing: the address bar follows the page that is open in Material's settings dialog
 * (server settings, plugin pages, extra player settings, Extras), so a refresh opens it again, and
 * 'back' goes to the previous page in the dialog instead of closing the whole dialog.
 *
 * Loaded by the MaterialRouting plugin. Relies on Material Skin internals (bus, openServerSettings,
 * #embeddedIframe); if they are missing it does nothing.
 */
(function () {
    'use strict';
    if (window.mskRouting) {
        return;
    }
    window.mskRouting = { version: 2, stack: function () { return stack.map(function (i) { return i.url; }); } }; // for the console

    var SERVER_BASIC = '/material/settings/server/basic.html';
    var stack = [];          // pages of the open dialog, {key, url}; the last one is shown
    var kind = undefined;    // 'server' | 'other', undefined when the dialog is closed
    var title = undefined;
    var pending = undefined; // page to open after the first load (refresh)
    var session = 0;         // number of the opened dialog, part of the marks in the browser's history
    var pos = -1;            // number of the iframe's history item that is shown
    var replacing = false;   // the next load replaces the shown history item
    var hooked = typeof WeakSet == 'function' ? new WeakSet() : undefined;

    function relUrl(href) {
        try {
            var u = new URL(href, window.location.href);
            if (u.origin !== window.location.origin || u.protocol == 'about:') {
                return undefined;
            }
            return u.pathname + u.search.replace(/[?&]+$/, ''); // without the '?' or '&' added by syncVm
        } catch (e) {
            return undefined;
        }
    }

    function hasNativeRouting() {
        return typeof iframeLocalUrl == 'function';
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
        // up to 0.1.1 this was '#page=', which Material 6.5.1 and 6.5.2 use themselves
        var other = res.dialog || (hasNativeRouting() ? undefined : res.page);
        if (other && other.charAt(0) == '/') {
            return { kind: 'other', page: other, title: res.title };
        }
        return undefined;
    }

    // Readable: '/', ':' and ',' stay as they are.
    function enc(text) {
        return encodeURIComponent(text).replace(/%2F/gi, '/').replace(/%3A/gi, ':').replace(/%2C/gi, ',');
    }

    // Splits off the player, which Material and the settings forms add as player= or playerid=.
    function splitPlayer(url) {
        var q = url.indexOf('?');
        var player = undefined;
        var params = q < 0 ? [] : url.substring(q + 1).split('&').filter(function (kv) {
            var name = kv.split('=')[0];
            if ('player' == name || 'playerid' == name) {
                player = player || kv.substring(name.length + 1).replace(/%3A/gi, ':');
                return false;
            }
            return kv.length > 0;
        });
        return { page: (q < 0 ? url : url.substring(0, q)) + (params.length > 0 ? '?' + params.join('&') : ''), player: player };
    }

    // Saving a form loads the same page with other player parameters, so pages are compared without them.
    function pageKey(url) {
        return splitPlayer(url).page;
    }

    function setHash(url) {
        var base = window.location.pathname + window.location.search;
        var full = base;
        if (undefined != url) {
            var parts = splitPlayer(url);
            if ('server' == kind) { // does not depend on the player
                full += '#settings=' + enc(parts.page);
            } else {
                var page = parts.page + (parts.player ? (parts.page.indexOf('?') < 0 ? '?' : '&') + 'player=' + parts.player : '');
                full += '#dialog=' + enc(page) + (title ? '&title=' + enc(title) : '');
            }
        }
        if (full != base + window.location.hash) {
            try {
                window.history.replaceState(window.history.state, '', full);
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
            return undefined; // page from another server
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

    function top() {
        return stack[stack.length - 1];
    }

    // Marks the iframe's history item, to recognise it when the browser returns to it. This also makes
    // the browser forget that the page came from a form, so going back does not send the form again.
    function mark(number) {
        pos = number;
        try {
            frame().contentWindow.history.replaceState({ mskRouting: session + ':' + number }, '');
        } catch (e) { }
    }

    // Number of the shown history item, -1 if it is from an earlier dialog, undefined if it is new.
    function marked() {
        try {
            var state = frame().contentWindow.history.state;
            var parts = state && state.mskRouting ? state.mskRouting.split(':') : undefined;
            return parts ? (parts[0] == session ? parseInt(parts[1]) : -1) : undefined;
        } catch (e) {
            return undefined;
        }
    }

    function replacePage(url) {
        replacing = true;
        frame().contentWindow.location.replace(url);
    }

    function onLoad() {
        if (undefined == kind) {
            return;
        }
        var url = framePage();
        if (undefined == url) {
            return;
        }
        var key = pageKey(url);
        var number = marked();
        var wasReplaced = replacing;
        replacing = false;

        if (undefined != number && number < pos) {
            // The browser's back button. Several items can hold the same page (one for each save),
            // so what counts is the previous page in the dialog, not the page the browser returned to.
            pos = number;
            if (!goPrev()) {
                var vm = dialogVm();
                if (vm) {
                    vm.close();
                }
            }
            return;
        }
        if (undefined == number) {
            mark(wasReplaced ? Math.max(pos, 0) : pos + 1);
        } else {
            pos = number;
        }

        if (undefined != pending) {
            var target = pending;
            pending = undefined;
            if (pageKey(target) != key) {
                stack.push({ key: key, url: url });
                replacePage(target);
                return;
            }
        }
        if (stack.length > 1 && stack[stack.length - 2].key == key) {
            stack.pop(); // the arrow in the dialog's toolbar
        } else if (stack.length < 1 || top().key != key) {
            stack.push({ key: key, url: url });
        }
        setHash(top().url);
        syncVm();
    }

    // Goes to the previous page in the dialog. Returns false if there is none.
    function goPrev() {
        if (stack.length < 2) {
            return false;
        }
        stack.pop();
        setHash(top().url);
        syncVm();
        var shown = framePage();
        if (undefined == shown || pageKey(shown) != top().key) {
            replacePage(top().url);
        }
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

    // The arrow in the dialog's toolbar uses the dialog's 'history' list (empty = close the dialog), which
    // does not get the pages opened from within the iframe (e.g. with the drop-down). So it is filled
    // from our list. An item equal to the current 'src' would not change the iframe, so it gets '?' or '&'.
    function syncVm() {
        var vm = dialogVm();
        if (!vm) {
            return;
        }
        var src = vm.src;
        vm.history = stack.slice(0, -1).map(function (item) {
            return item.url == src ? item.url + (item.url.indexOf('?') < 0 ? '?' : '&') : item.url;
        });
        if (undefined != vm.browserEntries) {
            vm.browserEntries = 0; // Material 6.5.1 and 6.5.2: use the list, not its own count of history items
        }
    }

    function restore(saved, tries) {
        if ('server' == saved.kind) {
            if (typeof openServerSettings != 'function') {
                return;
            }
            if (!bus.$store.state.unlockAll) { // set when the server has answered, stays false if settings are locked
                if (tries < 50) {
                    setTimeout(function () { restore(saved, tries + 1); }, 100);
                }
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
            // Material recognises Extras by a path relative to its own
            var page = saved.page.replace(/^\/material\/(plugins\/.*[?&]player=)/, '$1');
            bus.$emit('dlg.open', 'iframe', page, saved.title || '');
        }
    }

    function init() {
        if (!window.bus || !bus.$store || typeof DEFERRED_LOADED == 'undefined' || typeof lmsCommand != 'function') {
            setTimeout(init, 100);
            return;
        }
        if (typeof openPageFromUrlHash == 'function') {
            // Material does all of this itself, so only open addresses that were saved with this plugin.
            var saved = parseHash();
            if (saved && window.location.hash.indexOf('#page=') != 0) {
                var base = saved.kind == 'server' ? undefined : saved.page.replace(/^\/material\/(?=plugins\/)/, '');
                history.replaceState(history.state, '', window.location.pathname + window.location.search + '#page=' + enc(saved.page) +
                    (base ? '&base=' + enc(base) + '&title=' + enc(saved.title || '') : ''));
                openPageFromUrlHash();
            }
            return;
        }
        bus.$on('iframe.open', function (page, dlgTitle) {
            var serverTitle = typeof TB_SERVER_SETTINGS != 'undefined' && TB_SERVER_SETTINGS.title ? TB_SERVER_SETTINGS.title : undefined;
            kind = (serverTitle && dlgTitle && 0 == dlgTitle.indexOf(serverTitle)) || String(page).indexOf('server/basic.html') >= 0 ? 'server' : 'other';
            title = dlgTitle;
            stack = [];
            session++;
            pos = -1;
            replacing = false;
            bus.$nextTick(hookDialog);
        });
        bus.$on('iframeClosed', function () {
            stack = [];
            kind = undefined;
            pending = undefined;
            setHash(undefined);
        });
        // When the browser's back button reaches the item Material added on opening the dialog, Material asks
        // the dialog to close. A popstate listener here would run after Material's, so the request is caught
        // instead. The 'esc' key sends the same request, and still closes the dialog.
        var emit = bus.$emit;
        bus.$emit = function (name, dlg) {
            if ('closeDialog' == name && 'iframe' == dlg && window.event && 'popstate' == window.event.type && goPrev()) {
                if (typeof addBrowserHistoryItem == 'function') {
                    addBrowserHistoryItem(); // the dialog stays open, so it needs a new item
                }
                setHash(top().url);
                return bus;
            }
            return emit.apply(bus, arguments);
        };

        var saved = parseHash();
        if (saved) {
            setTimeout(function () { restore(saved, 0); }, 300);
        }
    }

    init();
})();
