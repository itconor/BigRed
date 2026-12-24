#!/bin/sh
# The quiz may answer whoever calls it, but never start a connection itself:
# not to the home network, not to the internet, not to this machine.
set -e
add() { iptables -w -C "$@" 2>/dev/null || iptables -w -I "$@"; }
iptables -w -n -L DOCKER-USER >/dev/null 2>&1 || iptables -w -N DOCKER-USER
add DOCKER-USER -i br-bigred -m conntrack --ctstate NEW -j DROP
add INPUT -i br-bigred -m conntrack --ctstate NEW -j DROP
add DOCKER-USER -o br-bigred ! -i br-bigred -m conntrack --ctstate NEW -j DROP
ip6tables -w -C INPUT -i br-bigred -j DROP 2>/dev/null || ip6tables -w -I INPUT -i br-bigred -j DROP
