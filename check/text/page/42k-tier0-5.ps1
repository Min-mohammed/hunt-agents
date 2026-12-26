w32tm /config /manualpeerlist:"<time-server>,0x8" /syncfromflags:manual /reliable:yes /update
w32tm /resync /rediscover
w32tm /query /source      # has to name your time server
