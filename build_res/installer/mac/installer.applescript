-- build_res/installer/mac/installer.applescript — 맥 설치 앱 'PitwAll Installer.app'(옛 이름 PitwAll 설치.app · AI 허브 설치.app — 12-19 영문 이름)
-- 12-19 · 고른 꼴: 설치 앱(두 번 누르면 진행 창만 뜨고 끝)
--   같은 폴더의 PitwAll-Mac.zip(없으면 옛 이름 PitwAll_맥.zip · AI허브_맥.zip)으로 설치 · 새 판으로 바꿈. 실제 일은 앱 안의 install-steps.sh가 단계마다 함(실패하면 그 까닭을 알림 창으로).
--   12-19 영어판: 처음에 언어를 고름(한국어 · English, 맥 언어가 먼저 골라져 있음) — 설치 글이 그 언어로,
--     고른 언어는 install-steps.sh lang 단계가 앱 설정 폴더에 남겨 앱이 처음 켤 때 설정 언어로 옮김(src/main/lang.js)
--   만드는 법(맥에서): bash tools/mk-mac-setup.sh "<만들 .app 경로>"
on run
	set myPath to POSIX path of (path to me)
	set dirPath to do shell script "dirname " & quoted form of myPath
	set stepsSh to quoted form of (myPath & "Contents/Resources/install-steps.sh")
	set dirQ to quoted form of dirPath

	-- 언어 고르기: 맥의 첫 언어가 한국어면 한국어를 먼저
	set macLang to do shell script "defaults read -g AppleLanguages 2>/dev/null | sed -n '2p' | tr -d ' \",' | cut -c1-2"
	if macLang is "ko" then
		set firstPick to "한국어"
	else
		set firstPick to "English"
	end if
	set picked to choose from list {"한국어", "English"} with title "PitwAll" with prompt "PitwAll에 쓸 언어를 골라 주세요.
Choose a language for PitwAll." default items {firstPick} OK button name "OK" cancel button name "Cancel"
	if picked is false then return
	if item 1 of picked is "English" then
		set L to "en"
	else
		set L to "ko"
	end if
	set lq to quoted form of L

	if L is "en" then
		set steps to {{"check", "Checking the install file"}, {"stop", "Closing PitwAll"}, {"unzip", "Unzipping (takes a few seconds)"}, {"move", "Moving to Applications"}, {"sign", "Clearing macOS security flags"}, {"lang", "Saving language"}, {"space", "Checking settings"}}
		set tDesc to "Installing PitwAll  ·  by KY_Film"
		set tFail to "Couldn't install PitwAll"
		set tClose to "Close"
		set tOpening to "Opening"
		set tKcTitle to "Install PitwAll"
		set tKcOk to "Got it"
		set tKc to "Your Mac will soon ask for your keychain password twice.

PitwAll keeps each AI site's sign-in in the Mac keychain (the password vault on your Mac). This window is your Mac checking whether the newly installed PitwAll may open that vault. PitwAll and its helper each ask once, so you'll see it twice.

Both times, enter your Mac login password and click Always Allow. Your Mac checks the password itself; it isn't passed to PitwAll."
	else
		set steps to {{"check", "설치 파일 확인"}, {"stop", "켜져 있는 PitwAll을 끄는 중"}, {"unzip", "압축 푸는 중 (몇십 초)"}, {"move", "응용 프로그램 폴더에 넣는 중"}, {"sign", "맥 보안 표시 정리 중"}, {"lang", "언어 저장 중"}, {"space", "설정 확인 중"}}
		set tDesc to "PitwAll을 설치하는 중  ·  by KY_Film"   -- 서명(12-19 "설치 화면 아래")
		set tFail to "설치하지 못했어요"
		set tClose to "닫기"
		set tOpening to "켜는 중"
		set tKcTitle to "PitwAll 설치"
		set tKcOk to "알겠어요"
		set tKc to "곧 맥이 '키체인' 암호를 두 번 물어요.

PitwAll은 각 AI 사이트의 로그인 상태를 맥 키체인(맥 안의 암호 금고)에 잠가 둬요. 새로 설치한 PitwAll이 그 금고를 열어도 되는지 맥이 확인하는 창이에요. PitwAll 본체와 그 안의 도우미 프로그램이 한 번씩 물어서 두 번 떠요.

두 번 다 맥 로그인 암호를 넣고 「항상 허용」을 눌러 주세요. 암호는 맥이 직접 확인하고 PitwAll에는 전해지지 않아요."
	end if

	set n to count of steps
	set progress total steps to n + 1
	set progress completed steps to 0
	set progress description to tDesc
	repeat with i from 1 to n
		set s to item i of steps
		set progress additional description to (item 2 of s)
		try
			do shell script "/bin/bash " & stepsSh & " " & (item 1 of s) & " " & dirQ & " " & lq
		on error errMsg
			display alert tFail message errMsg as warning buttons {tClose} default button 1
			return
		end try
		set progress completed steps to i
	end repeat
	-- 키체인 안내: 이 맥에서 쓴 적이 있으면 새 판이 켜질 때 맥이 키체인 암호를 두 번 물음
	set kc to do shell script "/bin/bash " & stepsSh & " keychain " & dirQ & " " & lq
	if kc is "yes" then
		display dialog tKc with title tKcTitle buttons {tKcOk} default button 1 with icon note
	end if
	set progress additional description to tOpening
	do shell script "/bin/bash " & stepsSh & " open " & dirQ & " " & lq
	set progress completed steps to n + 1
end run
