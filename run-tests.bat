@echo off
set SESSION_SECRET=phase24-final-secret-32-chars-minimum-abcdef123456
set RATE_LIMIT_SALT=phase24-final-salt-32-chars-minimum-abcdef123456
pushd "C:\Users\HomePC\Desktop\REAL ESTATE"
node --experimental-test-coverage --test tests\unit\*.test.mjs 2>&1 > test-output.txt
popd
echo.
echo TEST RESULTS:
findstr /C:"passed" test-output.txt
findstr /C:"failed" test-output.txt