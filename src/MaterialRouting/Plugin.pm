package Plugins::MaterialRouting::Plugin;

# Material Skin: adresa u adres baru prati stranicu otvorenu u dijalogu podesavanja (Server settings,
# stranice pluginova). Refresh ponovo otvara istu stranicu, a Back ide na prethodnu stranicu u dijalogu
# umesto da zatvori ceo dijalog. Sav posao radi HTML/EN/plugins/MaterialRouting/material/routing.js;
# plugin samo postavlja blok u <prefs>/material-skin/custom.js koji tu skriptu ucitava.

use strict;
use warnings;
use utf8;
use base qw(Slim::Plugin::Base);

use File::Spec ();

use Slim::Utils::Log;
use Slim::Utils::Prefs;

use Plugins::MaterialRouting::MaterialBridge;

my $log = Slim::Utils::Log->addLogCategory({
	category     => 'plugin.materialrouting',
	defaultLevel => 'WARN',
	description  => 'PLUGIN_MATERIALROUTING',
});

sub initPlugin {
	my $class = shift;
	$class->SUPER::initPlugin(@_);

	my $mdir = File::Spec->catdir(Slim::Utils::Prefs::dir(), 'material-skin');
	eval { Plugins::MaterialRouting::MaterialBridge::install($mdir); 1 } or $log->error("Material Skin blok nije postavljen: $@");
}

sub getDisplayName { 'PLUGIN_MATERIALROUTING' }

1;
